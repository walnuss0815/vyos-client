package main

import (
	"fmt"
	"strings"

	"github.com/walnuss0815/vyos-client/backend/internal/testutil"
)

// ethernetCard is what `ethtool` says about a port. Without modes, it is a
// virtual card, whose speed can't be fixed.
type ethernetCard struct {
	driver   string
	speed    string
	modes    []string
	ringMax  int
	fixedToo bool
	offloads []string
}

var (
	gigabitModes  = []string{"10baseT/Half", "10baseT/Full", "100baseT/Half", "100baseT/Full", "1000baseT/Full"}
	fastModes     = append(gigabitModes[:len(gigabitModes):len(gigabitModes)], "2500baseT/Full")
	usualOffloads = []string{
		"rx-checksumming", "scatter-gather", "tcp-segmentation-offload", "generic-segmentation-offload", "generic-receive-offload",
	}
)

// seedEthernetCards has fast ports without support for hardware flowtables, two
// older ones, and a USB adapter that can't change much. eth3 and eth5 have no
// cable. The speed of eth4 is fixed.
func seedEthernetCards(fake *testutil.FakeVyOS) {
	intel := func(speed string) ethernetCard {
		return ethernetCard{driver: "igc", speed: speed, modes: fastModes, ringMax: 4096, offloads: usualOffloads}
	}
	older := ethernetCard{driver: "igb", speed: "1000Mb/s", modes: gigabitModes, ringMax: 4096, offloads: append(usualOffloads[:5:5], "hw-tc-offload")}
	fixed := older
	fixed.fixedToo = true
	usb := ethernetCard{driver: "cdc_ether", speed: "", offloads: []string{"generic-receive-offload"}}
	for name, card := range map[string]ethernetCard{
		"eth0": intel("1000Mb/s"), "eth1": intel("2500Mb/s"), "eth2": intel("2500Mb/s"), "eth3": intel(""), "eth8": intel("2500Mb/s"),
		"eth4": fixed, "eth7": older, "eth9": older, "eth5": usb,
	} {
		fake.ShowOutputs["interfaces ethernet "+name+" physical"] = card.physical(name)
		var offloads strings.Builder
		for _, feature := range card.offloads {
			fmt.Fprintf(&offloads, "%-30son\n", feature)
		}
		fake.ShowOutputs["interfaces ethernet "+name+" physical offload"] = offloads.String()
	}
}

func (c ethernetCard) physical(name string) string {
	modes, speed, duplex, link, negotiation, rings := "Not reported", c.speed, "Full", "yes", "on", "netlink error: Operation not supported\n"
	if len(c.modes) > 0 {
		modes = strings.Join(c.modes, "\n\t                        ")
	}
	if speed == "" {
		speed, duplex, link = "Unknown!", "Unknown! (255)", "no"
	}
	if c.fixedToo || len(c.modes) == 0 {
		negotiation = "off"
	}
	if c.ringMax > 0 {
		rings = fmt.Sprintf("Pre-set maximums:\nRX:\t\t%d\nRX Mini:\tn/a\nTX:\t\t%d\nCurrent hardware settings:\nRX:\t\t256\nTX:\t\t256\n", c.ringMax, c.ringMax)
	}
	return "Settings for " + name + ":\n" +
		"\tSupported link modes:   " + modes + "\n\tSupported pause frame use: Symmetric\n" +
		"\tSpeed: " + speed + "\n\tDuplex: " + duplex + "\n\tAuto-negotiation: " + negotiation + "\n\tLink detected: " + link + "\n" +
		"Ring parameters for " + name + ":\n" + rings + "driver: " + c.driver + "\n"
}
