package vyos

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Hardware is what the router runs on, with the words of VyOS. Fields are
// empty if VyOS doesn't know them. Don't log it: the serial number identifies
// the device.
type Hardware struct {
	// SystemType is "bare metal", "container" or such as "KVM guest".
	SystemType string `json:"systemType"`
	Vendor     string `json:"vendor"`
	Model      string `json:"model"`
	Serial     string `json:"serial"`
	BootVia    string `json:"bootVia"`
	// SecureBoot is missing on older releases.
	SecureBoot string `json:"secureBoot"`
}

// Sensor is a temperature or the speed of a fan.
type Sensor struct {
	Chip string `json:"chip"`
	Name string `json:"name"`
	// Value is as VyOS prints it, such as "+45.0°C" or "1180 RPM".
	Value string `json:"value"`
	// TooHot is set if the value is above a limit that the sensor has itself.
	TooHot bool `json:"tooHot"`
}

// DiskHealth is what a disk says about itself. What it doesn't say is missing.
type DiskHealth struct {
	// Health is "passed", "failed" or empty.
	Health string `json:"health"`
	// PercentageUsed is how much of its life an SSD has behind it. It can be
	// above 100.
	PercentageUsed     *int `json:"percentageUsed,omitempty"`
	TemperatureCelsius *int `json:"temperatureCelsius,omitempty"`
	PowerOnHours       *int `json:"powerOnHours,omitempty"`
}

var (
	errUnknownHardware = errors.New("vyos: unexpected answer for the hardware")
	errUnknownSensors  = errors.New("vyos: unexpected answer for the sensors")
	errUnknownDisks    = errors.New("vyos: unexpected answer for the disks")

	sensorChipPattern = regexp.MustCompile(`^[\w.]+-\w+-[\w-]+$`)
	// The degree sign depends on the character set.
	sensorValuePattern = regexp.MustCompile(`^([^:]+):\s+([+-]?\d+(?:\.\d+)?\s*(?:[^\w\s]{0,2}C|RPM))\b(.*)$`)
	sensorLimitPattern = regexp.MustCompile(`\b(?:high|max|crit|emerg)\s*=\s*([+-]?\d+(?:\.\d+)?)`)
	leadingNumber      = regexp.MustCompile(`^[+-]?\d+(?:\.\d+)?`)
	sensorNumber       = regexp.MustCompile(`[+-]?\d+(?:\.\d+)?`)

	diskNamePattern = regexp.MustCompile(`^(sd[a-z]{1,3}|nvme\d{1,3}n\d{1,3})$`)
	// SATA and NVMe disks have the first line, SAS disks the second one.
	diskHealthPattern    = regexp.MustCompile(`(?m)^SMART overall-health self-assessment test result:\s*(.+?)\s*$`)
	diskSASHealthPattern = regexp.MustCompile(`(?m)^SMART Health Status:\s*(.+?)\s*$`)
	diskUsedPattern      = regexp.MustCompile(`(?m)^Percentage [Uu]sed(?: endurance indicator)?:\s*(\d+)%`)

	// In the order of preference.
	diskTemperaturePatterns = []*regexp.Regexp{
		regexp.MustCompile(`(?m)^(?:Temperature|Current Drive Temperature):\s*(\d+) C`),
		diskAttributePattern("194", `Temperature_\w+`),
		diskAttributePattern("190", `Airflow_Temperature_\w+`),
	}
	diskHoursPatterns = []*regexp.Regexp{
		regexp.MustCompile(`(?m)^Power On Hours:\s*(\d[\d.,']*)\s*$`),
		regexp.MustCompile(`(?m)^Accumulated power on time, hours:minutes (\d+):`),
		diskAttributePattern("9", `Power_On_Hours\w*`),
	}
)

// diskAttributePattern finds the raw value in the attribute table of a SATA
// disk. The names differ by maker, so the number alone isn't enough.
func diskAttributePattern(id, name string) *regexp.Regexp {
	return regexp.MustCompile(`(?m)^\s*` + id + `\s+` + name + `\s+0x[0-9a-f]+\s+\d+\s+\d+\s+\S+\s+\S+\s+\S+\s+\S+\s+(\d+)`)
}

// ShowHardware returns what the router runs on.
func (c *Client) ShowHardware(ctx context.Context) (*Hardware, error) {
	out, err := c.Show(ctx, []string{"version"})
	if err != nil {
		return nil, withoutOutput(err, "the hardware")
	}
	values := map[string]string{}
	for _, line := range strings.Split(out, "\n") {
		label, value, _ := strings.Cut(line, ":")
		if value = strings.TrimSpace(value); value != "Unknown" {
			values[label] = value
		}
	}
	if values["System type"] == "" {
		return nil, errUnknownHardware
	}
	return &Hardware{
		SystemType: values["System type"],
		Vendor:     values["Hardware vendor"],
		Model:      values["Hardware model"],
		Serial:     values["Hardware S/N"],
		BootVia:    values["Boot via"],
		SecureBoot: values["Secure Boot"],
	}, nil
}

// ShowSensors returns the temperatures and fans, and none if VyOS finds no
// sensors. Don't repeat it then: VyOS searches the hardware each time.
func (c *Client) ShowSensors(ctx context.Context) ([]Sensor, error) {
	out, err := c.Show(ctx, []string{"environment", "sensors"})
	if err != nil {
		return nil, withoutOutput(err, "the sensors")
	}
	sensors := []Sensor{}
	if strings.Contains(out, "No sensors found") || strings.Contains(out, "no sensors available") {
		return sensors, nil
	}

	chip := ""
	// Whether the next line can have more limits of the last sensor.
	open := false
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimRight(line, " \r")
		if sensorChipPattern.MatchString(line) {
			chip, open = line, false
			continue
		}
		if open && strings.HasPrefix(strings.TrimLeft(line, " \t"), "(") {
			last := &sensors[len(sensors)-1]
			last.TooHot = last.TooHot || isAboveLimit(last.Value, line)
			continue
		}
		match := sensorValuePattern.FindStringSubmatch(line)
		open = match != nil && chip != "" && !belowAbsoluteZero(match[2])
		if open {
			sensors = append(sensors, Sensor{Chip: chip, Name: match[1], Value: match[2], TooHot: isAboveLimit(match[2], match[3])})
		}
	}
	if chip == "" {
		// VyOS 2026.02 refuses the API here, with success. Say what came, so
		// that the next case needs no guessing.
		first, _, _ := strings.Cut(strings.TrimSpace(out), "\n")
		first = sensorNumber.ReplaceAllString(first, "#")
		if len(first) > 80 {
			first = first[:80] + "..."
		}
		return nil, fmt.Errorf("%w (%d bytes, first line %q)", errUnknownSensors, len(out), first)
	}
	return sensors, nil
}

// belowAbsoluteZero is how VyOS shows a sensor that it can't read, such as
// -273.3°C. It isn't a temperature.
func belowAbsoluteZero(value string) bool {
	temperature, err := strconv.ParseFloat(leadingNumber.FindString(value), 64)
	return err == nil && strings.HasSuffix(value, "C") && temperature <= -273.15
}

func isAboveLimit(value, limits string) bool {
	if !strings.HasSuffix(value, "C") {
		return false
	}
	temperature, err := strconv.ParseFloat(leadingNumber.FindString(value), 64)
	if err != nil {
		return false
	}
	for _, match := range sensorLimitPattern.FindAllStringSubmatch(limits, -1) {
		// Boards without a real limit report 0 or less.
		if limit, err := strconv.ParseFloat(match[1], 64); err == nil && limit > 0 && temperature > limit {
			return true
		}
	}
	return false
}

// ListDisks returns the names of the SATA, SAS, USB and NVMe disks, such as
// "sda". Virtio disks and SD cards aren't among them.
func (c *Client) ListDisks(ctx context.Context) ([]string, error) {
	out, err := c.Show(ctx, []string{"hardware", "storage", "scsi"})
	if err != nil {
		return nil, withoutOutput(err, "the disks")
	}
	names := []string{}
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		if len(fields) < 3 || !strings.HasPrefix(fields[0], "[") {
			return nil, errUnknownDisks
		}
		name, ok := strings.CutPrefix(fields[len(fields)-1], "/dev/")
		if ok && fields[1] == "disk" && diskNamePattern.MatchString(name) {
			names = append(names, name)
		}
	}
	return names, nil
}

// ShowDiskHealth returns what the disk with this name from ListDisks says
// about itself. Without any health data, all fields are empty.
func (c *Client) ShowDiskHealth(ctx context.Context, name string) (*DiskHealth, error) {
	if !diskNamePattern.MatchString(name) {
		return nil, fmt.Errorf("vyos: invalid disk name %q", name)
	}
	out, err := c.Show(ctx, []string{"hardware", "storage", "smart", name})
	if err != nil {
		return nil, withoutOutput(err, "the health of a disk")
	}
	disk := &DiskHealth{
		PercentageUsed: diskNumber(out, 1000, diskUsedPattern),
		// More hours than in 100 years mean that the maker counts otherwise.
		PowerOnHours: diskNumber(out, 1_000_000, diskHoursPatterns...),
	}
	// Disks without a sensor report 0.
	if temperature := diskNumber(out, 150, diskTemperaturePatterns...); temperature != nil && *temperature > 0 {
		disk.TemperatureCelsius = temperature
	}
	if match := diskHealthPattern.FindStringSubmatch(out); match != nil {
		disk.Health = diskHealth(match[1], "PASSED")
	} else if match := diskSASHealthPattern.FindStringSubmatch(out); match != nil {
		disk.Health = diskHealth(match[1], "OK")
	}
	return disk, nil
}

func diskHealth(text, passed string) string {
	switch {
	case text == passed:
		return "passed"
	case strings.Contains(text, "FAIL"):
		return "failed"
	}
	return ""
}

// diskNumber returns the number that the first matching pattern finds, unless
// it is above maximum.
func diskNumber(text string, maximum int, patterns ...*regexp.Regexp) *int {
	for _, pattern := range patterns {
		match := pattern.FindStringSubmatch(text)
		if match == nil {
			continue
		}
		// NVMe disks have separators: "12,345".
		n, err := strconv.Atoi(strings.NewReplacer(",", "", ".", "", "'", "").Replace(match[1]))
		if err == nil && n <= maximum {
			return &n
		}
	}
	return nil
}
