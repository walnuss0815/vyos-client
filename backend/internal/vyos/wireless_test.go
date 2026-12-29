package vyos_test

import (
	"context"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// The same on 2025.11 and rolling. The second card doesn't tell the signal.
const wirelessStations = `Station            Signal    RX bytes    RX packets    TX bytes    TX packets
-----------------  --------  ----------  ------------  ----------  ------------
02:00:00:00:02:02  -30       1875        19            866         9
02:00:00:00:02:03            3000000000  1             0           0

`

func TestShowWirelessDevices(t *testing.T) {
	fake, c := newVPNTestClient(t)
	signal := -30
	for output, want := range map[string][]vyos.WirelessDevice{
		wirelessStations: {
			{MAC: "02:00:00:00:02:02", Signal: &signal, Received: 1875, Sent: 866},
			{MAC: "02:00:00:00:02:03", Received: 3000000000},
		},
		"Station    Signal    RX bytes    RX packets    TX bytes    TX packets\n" +
			"---------  --------  ----------  ------------  ----------  ------------\n": {},
	} {
		fake.ShowOutputs["interfaces wireless wlan1 stations"] = output
		got, err := c.ShowWirelessDevices(context.Background(), "wlan1")
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q = %+v, %v, want %+v", output, got, err, want)
		}
	}
	fake.ShowOutputs["interfaces wireless wlan1 stations"] = "No Wireless interfaces configured\n"
	if got, err := c.ShowWirelessDevices(context.Background(), "wlan1"); err == nil {
		t.Errorf("unknown output = %+v, want an error", got)
	}
}

func TestShowModem(t *testing.T) {
	fake, c := newVPNTestClient(t)
	for output, want := range map[string]*vyos.Modem{
		// As show_wwan.py prints it.
		"Access technology:  lte\nSignal quality:     67%\nOperator:           Example Mobile\nRegistration:       home\nPacket service:     attached\nState:              connected\n": {
			Interface: "wwan0", Technology: "lte", Signal: "67%", Operator: "Example Mobile",
		},
		"Access technology:  n/a\nSignal quality:     0%\nOperator:           n/a\nState:              searching\n": {
			Interface: "wwan0", Signal: "0%",
		},
		"No modem found for interface \"wwan0\"\n": nil,
		"Interface \"wwan0\" unconfigured!\n":      nil,
		// 2025.11 shows what qmicli prints.
		"LTE:\nRSSI: '-60 dBm'\nRSRQ: '-9 dB'\nRSRP: '-88 dBm'\nSNR: '14.0 dB'\nRadio Interface:   'lte'\n": nil,
		"Command not supported by Modem\n": nil,
	} {
		fake.ShowOutputs["interfaces wwan wwan0 signal"] = output
		if got, err := c.ShowModem(context.Background(), "wwan0"); err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%q = %+v, %v, want %+v", output, got, err, want)
		}
	}
}
