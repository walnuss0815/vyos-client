package main

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

const nvmeSmart = `=== START OF INFORMATION SECTION ===
Model Number:                       EXAMPLE NVMe 128GB
Serial Number:                      MOCKNVME0001

=== START OF SMART DATA SECTION ===
SMART overall-health self-assessment test result: PASSED

SMART/Health Information (NVMe Log 0x02)
Critical Warning:                   0x00
Temperature:                        44 Celsius
Available Spare:                    100%
Available Spare Threshold:          10%
Percentage Used:                    7%
Power On Hours:                     9,812
Media and Data Integrity Errors:    0
`

const failingSmart = `=== START OF INFORMATION SECTION ===
Device Model:     EXAMPLE HDD 2TB
Serial Number:    MOCKSATA0001

=== START OF READ SMART DATA SECTION ===
SMART overall-health self-assessment test result: FAILED!
Drive failure expected in less than 24 hours. SAVE ALL DATA.

ID# ATTRIBUTE_NAME          FLAG     VALUE WORST THRESH TYPE      UPDATED  WHEN_FAILED RAW_VALUE
  5 Reallocated_Sector_Ct   0x0033   001   001   036    Pre-fail  Always   FAILING_NOW 4092
  9 Power_On_Hours          0x0032   041   041   000    Old_age   Always       -       52103
194 Temperature_Celsius     0x0022   039   052   000    Old_age   Always       -       39 (Min/Max 18/52)
`

// sensorsOutput has one sensor above its limit.
func sensorsOutput(elapsed time.Duration) string {
	wave := math.Sin(elapsed.Seconds() / 60)
	return fmt.Sprintf(`coretemp-isa-0000
Package id 0:  +%.1f°C  (high = +105.0°C, crit = +105.0°C)
Core 0:        +%.1f°C  (high = +105.0°C, crit = +105.0°C)

nvme-pci-0100
Composite:    +43.9°C  (low  = -273.1°C, high = +69.8°C)
                       (crit = +84.8°C)

it8613-isa-0a30
in0:           1.10 V  (min =  +0.00 V, max =  +2.81 V)
fan2:         %d RPM  (min =    0 RPM)
temp1:        +71.0°C  (low  = +10.0°C, high = +65.0°C)  sensor = thermistor
`, 52+4*wave, 51+4*wave, 1180+int(40*wave))
}

// seedHardware is a small PC with a good and a failing disk, and a USB stick
// that says nothing about itself. It also has the other states that
// aren't of a single service.
func seedHardware(fake *testutil.FakeVyOS, elapsed func() time.Duration) {
	fake.ShowOutputs["version"] = `Version:          VyOS 2026.11.28-0014-rolling
Release train:    rolling

Architecture:     x86_64
Boot via:         installed image
System type:      bare metal
Secure Boot:      disabled

Hardware vendor:  Example Computers
Hardware model:   Mini PC N100
Hardware S/N:     MOCK-0001-2345
Hardware UUID:    00000000-0000-0000-0000-000000000001

Copyright:        VyOS maintainers and contributors
`
	fake.ShowFuncs["environment sensors"] = func() string { return sensorsOutput(elapsed()) }
	fake.ShowOutputs["hardware storage scsi"] = `[0:0:0:0]    disk    ATA      EXAMPLE HDD 2TB  1.0   /dev/sda 
[2:0:0:0]    disk    Example  USB Stick        1.00  /dev/sdb 
[N:0:0:1]    disk    EXAMPLE NVMe 128GB__1                      /dev/nvme0n1
`
	fake.ShowOutputs["hardware storage smart nvme0n1"] = nvmeSmart
	fake.ShowOutputs["hardware storage smart sda"] = failingSmart
	fake.ShowOutputs["hardware storage smart sdb"] = "/dev/sdb: Unknown USB bridge [0x0000:0x0001 (0x100)]\n" +
		"Please specify device type with the -d option.\n"

	fake.ShowFuncs["file /proc/net/stat/nf_conntrack"] = func() string {
		line := fmt.Sprintf("%08x  00000000 000000d7 00000000\n", 1843+int(210*math.Sin(elapsed().Seconds()/45)))
		return "########## FILE INFO ##########\nPath:\t\t/proc/1/net/stat/nf_conntrack\nType:\t\tASCII text\n\n" +
			"########## FILE DATA ##########\nentries  clashres found new\n" + strings.Repeat(line, 4)
	}

	fake.ShowOutputs["firewall group"] = "Firewall Groups\n\n" + formatTabulateTable(
		[]string{"Name", "Type", "References", "Members", "Timeout", "Expires"},
		[][]string{
			{"MOCK-SERVERS", "address_group", "ipv4-name-WAN-LAN-v4-10", "192.168.1.10"},
			{"", "", "", "192.168.1.11"},
			{"SCANNERS", "address_group(dynamic)", "ipv4-input-filter-40", "198.51.100.23", "3600", "3412"},
			{"", "", "", "203.0.113.99", "3600", "181"},
			{"SCANNERS-6", "ipv6_address_group(dynamic)", "N/D", "N/D", "N/D", "N/D"},
		},
	)

	fake.ShowOutputs["ssh fingerprints"] = "SSH server public key fingerprints:\n\n" + formatTabulateTable(
		[]string{"Type", "Key Size", "Fingerprint", "Comment"},
		[][]string{
			{"ED25519", "256", "SHA256:MockMockMockMockMockMockMockMockMockMockMo1", "root@edge-router1"},
			{"ECDSA", "256", "SHA256:MockMockMockMockMockMockMockMockMockMockMo2", "root@edge-router1"},
			{"RSA", "3072", "SHA256:MockMockMockMockMockMockMockMockMockMockMo3", "root@edge-router1"},
		},
	)
	fake.ShowOutputs["ssh dynamic-protection"] = "Blocked attackers:\n198.51.100.23\n2001:db8:bad::23\n"

	fake.ShowOutputs["ip route vrf cameras json"] = mustJSON(map[string]any{
		"0.0.0.0/0": []map[string]any{{
			"protocol": "static", "selected": true, "distance": 210, "metric": 0, "uptime": "3d02h15m", "vrfName": "cameras",
			"nexthops": []map[string]any{{"ip": "192.168.60.254", "interfaceName": "eth1.60", "active": true}},
		}},
		"192.168.60.0/24": []map[string]any{{
			"protocol": "connected", "selected": true, "distance": 0, "metric": 0, "uptime": "3w2d05h", "vrfName": "cameras",
			"nexthops": []map[string]any{{"directlyConnected": true, "interfaceName": "eth1.60", "active": true}},
		}},
	})
	fake.ShowOutputs["ipv6 route vrf cameras json"] = "{\n}\n"
}
