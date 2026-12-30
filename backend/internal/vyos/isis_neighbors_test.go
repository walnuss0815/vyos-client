package vyos_test

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func TestShowISISNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	ctx := context.Background()
	const header = "Area VyOS:\n System Id           Interface   L  State         Holdtime SNPA\n"

	fake.ShowOutputs["isis neighbor"] = header +
		" core1               eth1        1  Up            28       6a47.be6b.52bc\n" +
		" core1               eth1        2  Initializing  -        6a47.be6b.52bc\n" +
		" 1920.0200.2102      eth2        3  Down          -        2020.2020.2020\n"
	want := []vyos.ISISNeighbor{
		{Name: "core1", Interface: "eth1", Level: 1, State: "Up"},
		{Name: "core1", Interface: "eth1", Level: 2, State: "Initializing"},
		{Name: "1920.0200.2102", Interface: "eth2", Level: 3, State: "Down"},
	}
	if got, err := c.ShowISISNeighbors(ctx, ""); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}

	// Names of 20 and interfaces of 12 characters fill their columns.
	fake.ShowOutputs["isis neighbor"] = header +
		" edge-router-berlin-01eth1        1  Up            28       6a47.be6b.52bc\n" +
		" edge-router-berlin1 eth1        2  Up            28       6a47.be6b.52bc\n" +
		" core1               bond0.100.20012  Up            28       6a47.be6b.52bc\n" +
		" core1               bond0.100.203  Initializing  -        6a47.be6b.52bc\n" +
		" edge-router-berlin-01bond0.100.20011  Up            28       6a47.be6b.52bc\n"
	want = []vyos.ISISNeighbor{
		{Name: "edge-router-berlin-01", Interface: "eth1", Level: 1, State: "Up"},
		{Name: "edge-router-berlin1", Interface: "eth1", Level: 2, State: "Up"},
		{Name: "core1", Interface: "bond0.100.2001", Level: 2, State: "Up"},
		{Name: "core1", Interface: "bond0.100.20", Level: 3, State: "Initializing"},
		{Name: "edge-router-berlin-01bond0.100.2001", Level: 1, State: "Up"},
	}
	if got, err := c.ShowISISNeighbors(ctx, ""); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("long names: got %+v, %v, want %+v", got, err, want)
	}

	fake.ShowOutputs["isis vrf red neighbor"] = header
	if got, err := c.ShowISISNeighbors(ctx, "red"); err != nil || got == nil || len(got) != 0 {
		t.Errorf("in a VRF without neighbors: got %+v, %v", got, err)
	}
	if _, err := c.ShowISISNeighbors(ctx, "red neighbor; x"); err == nil {
		t.Error("accepted an invalid VRF name")
	}

	fake.ShowOutputs["isis neighbor"] = "\n"
	if _, err := c.ShowISISNeighbors(ctx, ""); !errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("not running: got %v", err)
	}
	fake.ShowOutputs["isis neighbor"] = "isisd is not running\n"
	if got, err := c.ShowISISNeighbors(ctx, ""); err == nil || errors.Is(err, vyos.ErrNotConfigured) {
		t.Errorf("unknown answer: got %+v, %v", got, err)
	}
}

func TestShowOpenFabricNeighbors(t *testing.T) {
	fake, c := newNeighborClient(t)
	fake.ShowOutputs["openfabric neighbor"] = "Area FAB:\n" +
		" System Id           Interface   L  State         Holdtime SNPA\n" +
		" spine1              eth1        2  Up            9        2020.2020.2020\n" +
		"Area TWO:\n" +
		" System Id           Interface   L  State         Holdtime SNPA\n" +
		" spine2              eth2        2  Up            9        2020.2020.2020\n"
	want := []vyos.ISISNeighbor{
		{Name: "spine1", Interface: "eth1", Domain: "FAB", Level: 2, State: "Up"},
		{Name: "spine2", Interface: "eth2", Domain: "TWO", Level: 2, State: "Up"},
	}
	if got, err := c.ShowOpenFabricNeighbors(context.Background()); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
}
