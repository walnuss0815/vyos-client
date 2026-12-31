package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const versionStream = `Version:          VyOS 2025.11
Release train:    circinus

Build commit ID:  0123456789abcd

Architecture:     x86_64
Boot via:         livecd
System type:      KVM guest

Hardware vendor:  QEMU
Hardware model:   Standard PC (i440FX + PIIX, 1996)
Hardware S/N:     
Hardware UUID:    Unknown

Copyright:        VyOS maintainers and contributors
`

func TestShowHardware(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	rolling := strings.NewReplacer(
		"KVM guest\n", "bare metal\nSecure Boot:      n/a (BIOS)\n", "livecd", "installed image", "S/N:     ", "S/N:     MOCK:1",
		"QEMU", "Unknown",
	).Replace(versionStream)
	for name, test := range map[string]struct {
		out  string
		want vyos.Hardware
	}{
		"stream": {versionStream, vyos.Hardware{
			SystemType: "KVM guest", Vendor: "QEMU", Model: "Standard PC (i440FX + PIIX, 1996)", BootVia: "livecd",
		}},
		"rolling": {rolling, vyos.Hardware{
			SystemType: "bare metal", Model: "Standard PC (i440FX + PIIX, 1996)", Serial: "MOCK:1", BootVia: "installed image",
			SecureBoot: "n/a (BIOS)",
		}},
	} {
		fake.ShowOutputs["version"] = test.out
		if got, err := c.ShowHardware(context.Background()); err != nil || *got != test.want {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, test.want)
		}
	}
}

func TestShowSensors(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	for name, test := range map[string]struct {
		out  string
		want []vyos.Sensor
	}{
		"none on rolling": {"No sensors found\n", []vyos.Sensor{}},
		"none on stream":  {"VyOS running under hypervisor, no sensors available\n", []vyos.Sensor{}},
		"NVMe disk": {
			"nvme-pci-0050\nComposite:    +49.9°C  (low  = -273.1°C, high = +69.8°C)\n                       (crit = +99.8°C)\n\n",
			[]vyos.Sensor{{Chip: "nvme-pci-0050", Name: "Composite", Value: "+49.9°C"}},
		},
		"limit on the next line": {
			"nvme-pci-0050\nComposite:    +90.0°C  (low  = -273.1°C)\n                       (crit = +84.8°C)\n",
			[]vyos.Sensor{{Chip: "nvme-pci-0050", Name: "Composite", Value: "+90.0°C", TooHot: true}},
		},
		"board": {
			"coretemp-isa-0000\nPackage id 0:  +80.0°C  (high = +80.0°C, crit = +100.0°C)\n\n" +
				"nct6775-isa-0290\n" +
				"in0:         +0.88 V  (min =  +0.00 V, max =  +0.50 V)  ALARM\n" +
				"             (crit = +1.00 V)\n" +
				"fan1:       1180 RPM  (min =    0 RPM, max = 100 RPM)\n" +
				"SYSTIN:     +34.0°C  (high = +0.0°C, hyst = +0.0°C)  ALARM  sensor = thermistor\n" +
				"AUXTIN:     +76.0°C  (high = +80.0°C, hyst = +75.0°C, crit low = -5.0°C)\n" +
				"PECI:           N/A  (high = +80.0°C)\n" +
				"intrusion0:  ALARM\n",
			[]vyos.Sensor{
				{Chip: "coretemp-isa-0000", Name: "Package id 0", Value: "+80.0°C"},
				{Chip: "nct6775-isa-0290", Name: "fan1", Value: "1180 RPM"},
				{Chip: "nct6775-isa-0290", Name: "SYSTIN", Value: "+34.0°C"},
				{Chip: "nct6775-isa-0290", Name: "AUXTIN", Value: "+76.0°C"},
			},
		},
		// A sensor that VyOS can't read has no value or the one of absolute zero.
		"missing sensors": {
			"iwlwifi_1-virtual-0\ntemp1:            N/A  \n\n" +
				"acpitz-acpi-0\ntemp1:       -273.3°C  \ntemp2:        +27.8°C  \n\n" +
				"coretemp-isa-0000\n" +
				"Package id 0:  +38.0°C  (high = +105.0°C, crit = +105.0°C)\n" +
				"Core 0:        +38.0°C  (high = +105.0°C, crit = +105.0°C)\n" +
				"Core 1:        +38.0°C  (high = +105.0°C, crit = +105.0°C)\n" +
				"Core 2:        +38.0°C  (high = +105.0°C, crit = +105.0°C)\n" +
				"Core 3:        +38.0°C  (high = +105.0°C, crit = +105.0°C)\n",
			[]vyos.Sensor{
				{Chip: "acpitz-acpi-0", Name: "temp2", Value: "+27.8°C"},
				{Chip: "coretemp-isa-0000", Name: "Package id 0", Value: "+38.0°C"},
				{Chip: "coretemp-isa-0000", Name: "Core 0", Value: "+38.0°C"},
				{Chip: "coretemp-isa-0000", Name: "Core 1", Value: "+38.0°C"},
				{Chip: "coretemp-isa-0000", Name: "Core 2", Value: "+38.0°C"},
				{Chip: "coretemp-isa-0000", Name: "Core 3", Value: "+38.0°C"},
			},
		},
		"without a degree sign": {
			"k10temp-pci-00c3\nTctl:         +97.5 C  (high = +95.0 C)\n",
			[]vyos.Sensor{{Chip: "k10temp-pci-00c3", Name: "Tctl", Value: "+97.5 C", TooHot: true}},
		},
	} {
		fake.ShowOutputs["environment sensors"] = test.out
		if got, err := c.ShowSensors(context.Background()); err != nil || !reflect.DeepEqual(got, test.want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, test.want)
		}
	}
}

// VyOS 2026.02 runs the script for the sensors as root, whom its own check
// refuses, and still answers with success. This is the answer as the API sent
// it. Every show command knows it, not only this one.
func TestShowRefused(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["environment sensors"] = "This account is not authorized to run this command\n"
	fake.ShowOutputs["system login users"] = "This account is not authorized to run this command\n"
	if _, err := c.ShowSensors(context.Background()); !errors.Is(err, vyos.ErrRefused) {
		t.Errorf("sensors: err = %v", err)
	}
	if _, err := c.Show(context.Background(), []string{"system", "login", "users"}); !errors.Is(err, vyos.ErrRefused) {
		t.Errorf("show: err = %v", err)
	}
	if _, err := c.ShowWithTimeout(context.Background(), []string{"system", "login", "users"}, time.Minute); !errors.Is(err, vyos.ErrRefused) {
		t.Errorf("show with timeout: err = %v", err)
	}
	// Only the whole output counts.
	fake.ShowOutputs["system login users"] = "Login  Type\nThis account is not authorized to run this command\n"
	if _, err := c.Show(context.Background(), []string{"system", "login", "users"}); err != nil {
		t.Errorf("a longer output is refused: %v", err)
	}
}

// An answer that nobody knows is logged with its kind, never with numbers.
func TestShowSensorsUnknownAnswer(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["environment sensors"] = "Something else\nwent wrong\n"
	_, err := c.ShowSensors(context.Background())
	if err == nil || !strings.Contains(err.Error(), `unexpected answer for the sensors (26 bytes, first line "Something else")`) {
		t.Errorf("err = %v", err)
	}

	// Numbers and long lines don't get into the log.
	fake.ShowOutputs["environment sensors"] = "temp1: +45.0°C " + strings.Repeat("x", 100) + "\n"
	if _, err = c.ShowSensors(context.Background()); err == nil || strings.Contains(err.Error(), "45") || strings.Contains(err.Error(), strings.Repeat("x", 100)) {
		t.Errorf("err = %v", err)
	}
}

func TestListDisks(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	fake.ShowOutputs["hardware storage scsi"] = `[1:0:0:0]    cd/dvd  QEMU     QEMU DVD-ROM     2.5+  /dev/sr0 
[1:0:1:0]    disk    ATA      EXAMPLE SSD      2.5+  /dev/sda 
[2:0:0:0]    disk    Example  Gone             1.0   -        
[3:0:0:0]    disk    Example  Strange          1.0   /dev/sda;id
[N:0:0:1]    disk    EXAMPLE NVMe__1                 /dev/nvme0n1
`
	if got, err := c.ListDisks(context.Background()); err != nil || !reflect.DeepEqual(got, []string{"sda", "nvme0n1"}) {
		t.Errorf("got %v, %v", got, err)
	}
	fake.ShowOutputs["hardware storage scsi"] = ""
	if got, err := c.ListDisks(context.Background()); err != nil || got == nil || len(got) != 0 {
		t.Errorf("without disks = %v, %v, want an empty list", got, err)
	}
}

const smartAttributes = "ID# ATTRIBUTE_NAME          FLAG     VALUE WORST THRESH TYPE      UPDATED  WHEN_FAILED RAW_VALUE\n"

func TestShowDiskHealth(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	n := func(n int) *int { return &n }
	const passed = "SMART overall-health self-assessment test result: PASSED\n"
	for name, test := range map[string]struct {
		out  string
		want vyos.DiskHealth
	}{
		"NVMe": {
			"Warning  Comp. Temp. Threshold:     70 Celsius\n" + passed +
				"Temperature:                        50 Celsius\nPercentage Used:                    103%\nPower On Hours:                     12,345\n",
			vyos.DiskHealth{Health: "passed", TemperatureCelsius: n(50), PercentageUsed: n(103), PowerOnHours: n(12345)},
		},
		"SATA": {
			passed + smartAttributes +
				"  9 Power_On_Hours          0x0003   100   100   000    Pre-fail  Always       -       731h+12m+01.220s\n" +
				"190 Airflow_Temperature_Cel 0x0003   069   069   050    Pre-fail  Always       -       31 (Min/Max 31/31)\n" +
				"194 Temperature_Celsius     0x0022   067   052   000    Old_age   Always       -       33 (Min/Max 18/52)\n",
			vyos.DiskHealth{Health: "passed", TemperatureCelsius: n(33), PowerOnHours: n(731)},
		},
		"other meaning of the numbers": {
			passed + smartAttributes +
				"  9 Power_On_Minutes        0x0032   100   100   000    Old_age   Always       -       50000\n" +
				"194 Temperature_Celsius     0x0022   067   052   000    Old_age   Always       -       223339937824\n",
			vyos.DiskHealth{Health: "passed"},
		},
		"failing": {
			"SMART overall-health self-assessment test result: FAILED!\nDrive failure expected in less than 24 hours. SAVE ALL DATA.\n",
			vyos.DiskHealth{Health: "failed"},
		},
		"unknown result": {
			"SMART overall-health self-assessment test result: UNKNOWN!\n",
			vyos.DiskHealth{},
		},
		"SAS": {
			"SMART Health Status: OK\n\nPercentage used endurance indicator: 4%\nCurrent Drive Temperature:     31 C\n" +
				"Accumulated power on time, hours:minutes 4321:12\n",
			vyos.DiskHealth{Health: "passed", TemperatureCelsius: n(31), PercentageUsed: n(4), PowerOnHours: n(4321)},
		},
		"failing SAS": {
			"SMART Health Status: DATA CHANNEL IMPENDING FAILURE GENERAL HARD DRIVE FAILURE [asc=5d, ascq=30]\n",
			vyos.DiskHealth{Health: "failed"},
		},
		"no SMART": {
			"SMART support is:     Unavailable - device lacks SMART capability.\n\nCurrent Drive Temperature:     0 C\n",
			vyos.DiskHealth{},
		},
		"gone":  {"Smartctl open device: /dev/sda failed: No such device\n", vyos.DiskHealth{}},
		"empty": {"", vyos.DiskHealth{}},
	} {
		fake.ShowOutputs["hardware storage smart sda"] = test.out
		if got, err := c.ShowDiskHealth(context.Background(), "sda"); err != nil || !reflect.DeepEqual(*got, test.want) {
			t.Errorf("%s = %+v, %v, want %+v", name, got, err, test.want)
		}
	}

	for _, name := range []string{"", "sda;id", "sda 1", "../sda", "sda\n", "-a", "sr0", "$(id)"} {
		if got, err := c.ShowDiskHealth(context.Background(), name); err == nil {
			t.Errorf("%q = %+v, want an error", name, got)
		}
	}
}

func TestHardware_Unknown(t *testing.T) {
	fake := testutil.New("test-key")
	t.Cleanup(fake.Close)
	c := newTestClient(t, fake)
	ctx := context.Background()
	for path, show := range map[string]func() (any, error){
		"version":               func() (any, error) { return c.ShowHardware(ctx) },
		"environment sensors":   func() (any, error) { return c.ShowSensors(ctx) },
		"hardware storage scsi": func() (any, error) { return c.ListDisks(ctx) },
	} {
		for _, text := range []string{"", "something new: 5\n", "Traceback (most recent call last):\n  File \"x.py\"\nValueError: 1\n"} {
			if text == "" && path == "hardware storage scsi" {
				continue
			}
			fake.ShowOutputs[path] = text
			if got, err := show(); err == nil {
				t.Errorf("%s: %q = %+v, want an error", path, text, got)
			}
		}
	}
}
