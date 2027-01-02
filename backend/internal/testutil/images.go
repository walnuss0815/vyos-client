package testutil

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
)

// Image is a version of VyOS on the disk of the fake server. Each has its own
// saved configuration.
type Image struct {
	Name string
	// Saved is its config.boot. For the running image, it is FakeVyOS.SavedConfig.
	Saved map[string]any
	// IsNew is true until the first boot, which migrates the configuration.
	IsNew bool
	// migrated is the configuration before that, and when it was migrated.
	// migratedFrom is the version that has written it.
	migrated     map[string]any
	migratedFrom string
	migratedAt   time.Time
}

// Install is what the installer does with one address.
type Install struct {
	// Name is the version in the ISO file.
	Name   string
	Output string
	// Error is the answer of an install that fails.
	Error string
	// FailsLate makes an install with an Error add the image and make it the
	// default before it fails.
	FailsLate bool
	// Takes is how long the installer runs.
	Takes time.Duration
	// CutAfter is when the web server gives up, which doesn't stop the
	// installer. 0 means never.
	CutAfter time.Duration
	// Silent never answers, as after a reboot of the router.
	Silent bool
	// Dies ends the installer without an answer or an image, as when VyOS runs
	// out of memory.
	Dies bool
	// Hangs keeps the installer running until EndInstaller.
	Hangs bool
	// Floods makes the API use more and more memory, as a wrong signature does.
	Floods bool
}

const installOutput = `The file is 552.000 MiB.
%sValidating image compatibility
Validating image checksums
Copying configuration directory
Copying SSH host keys
Copying SSH known_hosts files
Copying system image files
Cleaning up
Unmounting target filesystems
Removing temporary files
`

// SignedOutput and UnsignedOutput are what VyOS says to a successful install.
var (
	SignedOutput   = fmt.Sprintf(installOutput, "Validating signature\nSignature is valid\n")
	UnsignedOutput = fmt.Sprintf(installOutput, "Could not download minisig signature\n")
)

// KeepImages makes the fake server install, start and delete images of VyOS, as
// a router that was installed to a disk. The first one runs and is the default.
func (f *FakeVyOS) KeepImages(install func(url string) Install, images ...Image) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.install = install
	f.images = images
	f.defaultImage, f.runningImage = images[0].Name, images[0].Name
	f.Info["version"] = images[0].Name
	if f.SavedConfig == nil {
		f.SavedConfig = deepCopyMap(f.Config)
	}
	f.endInstaller = make(chan struct{})
}

// DefaultImage is the one that the next reboot starts.
func (f *FakeVyOS) DefaultImage() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.defaultImage
}

// RunFromLiveSystem makes no image the running one.
func (f *FakeVyOS) RunFromLiveSystem() { f.runningImage, f.images[0].Name = "", "other" }

// InstallersStarted is how many installers of the app have started, also those that have ended.
func (f *FakeVyOS) InstallersStarted() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.installersStarted
}

// EndInstaller kills an installer that hangs.
func (f *FakeVyOS) EndInstaller() { close(f.endInstaller) }

// installedImage is called with f.mu held.
func (f *FakeVyOS) installedImage(name string) {
	f.images = slices.Insert(f.images, 0, Image{Name: name, Saved: deepCopyMap(f.SavedConfig), IsNew: true, migratedFrom: f.runningImage})
	if !f.KeepDefault {
		f.defaultImage = name
	}
}

// InstallOnCLI is an install that somebody has just finished on the command line.
func (f *FakeVyOS) InstallOnCLI(name string) { f.Locked(func() { f.installedImage(name) }) }

// RunInstallerOnCLI starts or ends an installer of the command line.
func (f *FakeVyOS) RunInstallerOnCLI(running bool) { f.Locked(func() { f.cliInstaller = running }) }

// DeleteOnCLI deletes an image as somebody on the command line.
func (f *FakeVyOS) DeleteOnCLI(name string) {
	f.Locked(func() {
		f.images = slices.DeleteFunc(f.images, func(image Image) bool { return image.Name == name })
	})
}

// Locked runs change while no request is answered.
func (f *FakeVyOS) Locked(change func()) {
	f.mu.Lock()
	defer f.mu.Unlock()
	change()
}

func (f *FakeVyOS) image(name string) *Image {
	for i := range f.images {
		if f.images[i].Name == name {
			return &f.images[i]
		}
	}
	return nil
}

// addImage runs without f.mu, because VyOS answers others meanwhile.
func (f *FakeVyOS) addImage(w http.ResponseWriter, r *http.Request, url string) {
	install := f.install(url)
	f.mu.Lock()
	f.installers++
	f.installersStarted++
	f.flooding = install.Floods
	f.mu.Unlock()
	done := make(chan string, 1)
	go func() {
		if install.Hangs {
			<-f.endInstaller
		} else {
			time.Sleep(install.Takes)
		}
		f.mu.Lock()
		defer f.mu.Unlock()
		f.installers--
		f.flooding, f.apiMemory = false, 0
		message := install.Error
		switch {
		case message != "" && !install.FailsLate || install.Dies || install.Hangs:
		case f.image(install.Name) != nil:
			message = fmt.Sprintf("Error: [Errno 17] File exists: '/usr/lib/live/mount/persistence/boot/%s/rw/opt/vyatta/etc/config/'", install.Name)
		default:
			f.installedImage(install.Name)
		}
		done <- message
	}()
	var cut <-chan time.Time
	if install.CutAfter > 0 {
		cut = time.After(install.CutAfter)
	}
	select {
	case message := <-done:
		switch {
		case install.Silent:
			<-r.Context().Done()
		case message != "":
			writeError(w, 400, message)
		case install.Dies || install.Hangs:
			writeGatewayError(w, http.StatusBadGateway)
		default:
			writeSuccess(w, install.Output)
		}
	case <-cut:
		writeGatewayError(w, http.StatusGatewayTimeout)
	}
}

// writeGatewayError is the answer of nginx, which isn't JSON.
func writeGatewayError(w http.ResponseWriter, status int) {
	w.Header().Set("Content-Type", "text/html")
	w.WriteHeader(status)
	_, _ = fmt.Fprintf(w, "<html>\r\n<head><title>%d %s</title></head>\r\n</html>\r\n", status, http.StatusText(status))
}

// The caller of this and the functions below holds f.mu.
func (f *FakeVyOS) deleteImage(w http.ResponseWriter, name string) {
	switch {
	case f.image(name) == nil:
		writeError(w, 400, fmt.Sprintf("The image \"%s\" cannot be found\n", name))
	case name == f.runningImage || name == f.defaultImage:
		writeError(w, 400, fmt.Sprintf("The image \"%s\" cannot be deleted\n", name))
	default:
		f.images = slices.DeleteFunc(f.images, func(image Image) bool { return image.Name == name })
		writeSuccess(w, fmt.Sprintf("The image \"%s\" was successfully deleted\n", name))
	}
}

func (f *FakeVyOS) setDefaultImage(w http.ResponseWriter, name string) {
	switch {
	case f.image(name) == nil:
		writeError(w, 400, fmt.Sprintf("The image \"%s\" cannot be found\n", name))
	case name == f.defaultImage:
		writeError(w, 400, fmt.Sprintf("The image \"%s\" already configured as default\n", name))
	default:
		f.defaultImage = name
		writeSuccess(w, fmt.Sprintf("The image \"%s\" is now default boot image\n", name))
	}
}

// reboot starts the default image, and the API answers again after RebootTakes.
func (f *FakeVyOS) reboot() {
	f.downUntil = time.Now().Add(f.RebootTakes)
	if f.undo != nil {
		f.undo.Stop()
	}
	f.PendingConfirm = false
	f.image(f.runningImage).Saved = f.SavedConfig
	from := f.runningImage
	image := f.image(f.defaultImage)
	f.runningImage = image.Name
	f.SavedConfig = image.Saved
	if image.IsNew {
		image.IsNew = false
		if f.Migrate != nil {
			image.migrated, image.migratedFrom, image.migratedAt = deepCopyMap(image.Saved), from, time.Now()
			f.Migrate(f.SavedConfig)
		}
	}
	f.Config = deepCopyMap(f.SavedConfig)
	f.Info["version"] = image.Name
	f.archiveBy("vyos-boot-config-loader")
}

const confirmTimerFile = "/run/systemd/transient/commit-confirm.timer"

// showImages answers what "show" says about images, the installer and the files
// that belong to them.
func (f *FakeVyOS) showImages(key string) (string, bool) {
	if key == "file "+confirmTimerFile {
		if !f.PendingConfirm {
			return "File or directory " + confirmTimerFile + " not found.\n", true
		}
		return textFile(confirmTimerFile, "[Timer]\nOnActiveSec=2min\nRemainAfterElapse=no\n"), true
	}
	if f.images == nil {
		if key == "file /config/config.boot" && f.SavedConfig != nil {
			return textFile("/config/config.boot", configText(f.SavedConfig, "")), true
		}
		return "", false
	}
	image := f.image(f.runningImage)
	if image == nil {
		image = &Image{}
	}
	preMigration := "config.boot." + image.migratedAt.Format("20060102-150405") + ".pre-migration"
	path, isFile := strings.CutPrefix(key, "file ")
	switch {
	case key == "system image":
		width := len("Name")
		for _, image := range f.images {
			width = max(width, len(image.Name))
		}
		out := fmt.Sprintf("%-*s  Default boot    Running\n%s  --------------  ---------\n", width, "Name", strings.Repeat("-", width))
		for _, image := range f.images {
			yes := map[bool]string{true: "Yes"}
			out += strings.TrimRight(fmt.Sprintf("%-*s  %-14s  %s", width, image.Name, yes[image.Name == f.defaultImage], yes[image.Name == f.runningImage]), " ") + "\n"
		}
		return out, true
	case key == "system uptime" && !f.downUntil.IsZero():
		up := int(time.Since(f.downUntil).Seconds()) + 1
		return fmt.Sprintf("Uptime: %dh %dm %ds\n\nLoad averages:\n1  minute:   12.0%%\n5  minutes:  4.0%%\n15 minutes:  1.0%%", up/3600, up/60%60, up%60), true
	case key == "system processes":
		out := "    PID TTY      STAT   TIME COMMAND\n      1 ?        Ss     0:03 /sbin/init noautologin\n"
		for i := range f.installers {
			out += fmt.Sprintf("  %d ?        R      0:05 python3 /usr/libexec/vyos/op_mode/image_installer.py --action add --no-prompt --image-path http://bob:hunter2@example.com/vyos.iso\n", 6025+i)
		}
		if f.cliInstaller {
			out += "   7025 ?        S+     0:05 python3 /usr/libexec/vyos/op_mode/image_installer.py --action add --image-path http://bob:hunter2@example.com/other.iso\n"
		}
		return out, true
	case key == "system processes extensive":
		out := f.ShowOutputs[key]
		if out == "" {
			out = "    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n"
		}
		if f.flooding {
			f.apiMemory += 200 << 10
		}
		return out + fmt.Sprintf("   2831 root      20   0  999999 %d  24528 S   0.0   1.1   0:02.29 vyos-ht+\n", 90000+f.apiMemory), true
	case !isFile:
		return "", false
	case path == "/config/config.boot":
		return textFile(path, configText(f.SavedConfig, f.runningImage)), true
	case path == "/tmp/vyos-config-status":
		return textFile(path, map[bool]string{false: "0\n", true: "1\n"}[f.LoadIncomplete]), true
	case path == "/config":
		listing := f.ShowOutputs[key]
		if listing == "" {
			listing = "########## DIRECTORY LISTING ##########\nPath:\t /config\ntotal 24\n-rw-rw---- 1 root 3.1K Jan  1 17:02 config.boot\n"
		}
		if image.migrated != nil {
			listing += "-rw-r--r-- 1 root 3.3K Jan  1 17:02 " + preMigration + "\n"
		}
		return listing, true
	case path == "/config/"+preMigration && image.migrated != nil:
		return textFile(path, configText(image.migrated, image.migratedFrom)), true
	}
	if name, rest, ok := strings.Cut(path, "://"); ok {
		image := f.image(name)
		switch {
		case image == nil:
			return fmt.Sprintf("Image %s not found.\n", name), true
		case rest == "opt/vyatta/etc/config/config.boot":
			version := image.Name
			if image.IsNew {
				version = image.migratedFrom
			}
			return textFile(path, configText(image.Saved, version)), true
		}
	}
	_, isOutput := f.ShowOutputs[key]
	if _, isFunc := f.ShowFuncs[key]; !isOutput && !isFunc {
		return fmt.Sprintf("File or directory %s not found.\n", path), true
	}
	return "", false
}

func textFile(path, content string) string {
	return "########## FILE INFO ##########\nPath:\t\t" + path + "\nType:\t\tASCII text, with very long lines (559)\n" +
		"Owner:\t\troot:vyattacfg\nPermissions:\trw-rw----\nModified:\t2027-01-01 17:02:51\n\n########## FILE DATA ##########\n" + content
}

// RequestsTo returns the recorded requests to an endpoint of VyOS.
func (f *FakeVyOS) RequestsTo(endpoint string) []RecordedRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Collect(func(yield func(RecordedRequest) bool) {
		for _, r := range f.Requests {
			if r.Endpoint == endpoint && !yield(r) {
				return
			}
		}
	})
}
