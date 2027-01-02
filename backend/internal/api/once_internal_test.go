package api

import (
	"net/http"
	"strconv"
	"testing"
	"time"
)

func TestOnceResults_ExpireAndHaveALimit(t *testing.T) {
	var results onceResults
	now := time.Now()
	add := func(id string, at time.Time) (isNew bool) {
		result, isNew := results.claim(onceKey{id: id}, at)
		if isNew && result != nil {
			results.finish(result, http.StatusOK, "", nil, at)
		}
		return isNew
	}
	add("old", now)
	if add("old", now.Add(10*time.Minute)) {
		t.Error("forgotten after 10 minutes")
	}
	if !add("old", now.Add(time.Hour)) {
		t.Error("still known after an hour")
	}
	for i := range maxOnceResults + 5 {
		add(strconv.Itoa(i), now.Add(time.Hour+time.Duration(i)*time.Millisecond))
	}
	if len(results.byKey) > maxOnceResults {
		t.Errorf("%d results, want at most %d", len(results.byKey), maxOnceResults)
	}
	if add(strconv.Itoa(maxOnceResults+4), now.Add(time.Hour)) {
		t.Error("the newest one is gone")
	}

	var running onceResults
	for i := range maxOnceResults {
		running.claim(onceKey{id: strconv.Itoa(i)}, now)
	}
	if result, _ := running.claim(onceKey{id: "more"}, now.Add(time.Hour)); result != nil {
		t.Error("took one more, although all are still running")
	}
}
