package api

import (
	"crypto/rand"
	"net/http"
	"time"
)

// appStartHeader has the ID of the app's current start. Each answer has it, and
// the frontend sends the last one that it got with each change.
const appStartHeader = "X-App-Start"

// appStart is one start of the app. A restart forgets which requests have run
// (see once), and the browser can send one from before again, such as the change
// that made VyOS reboot the router.
type appStart struct {
	id string
	at time.Time
}

func newAppStart() appStart { return appStart{rand.Text(), time.Now()} }

// announce tells the frontend the ID with each answer, so that an open page
// notices a restart.
func (a appStart) announce(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set(appStartHeader, a.id)
		next.ServeHTTP(w, r)
	})
}

// refuseOlder runs h unless the request names an earlier start. Without the
// header, as from a script, it always runs.
func (a appStart) refuseOlder(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if id := r.Header.Get(appStartHeader); id != "" && id != a.id {
			writeJSON(w, http.StatusConflict, errorBody{
				Error: "The app has restarted since this was sent, so it wasn't done now. " +
					"It can have been done before the restart: look at what the router has, then try again if it is missing.",
				Restarted: &restarted{SecondsAgo: time.Since(a.at).Seconds()},
			})
			return
		}
		h(w, r)
	}
}
