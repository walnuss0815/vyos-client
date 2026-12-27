// Package webapp embeds and serves the built frontend single-page app.
//
// The dist/ directory is a placeholder (just an index.html) as checked
// into git; the real frontend build output is copied over it before
// `go build` runs (see /Makefile and /deploy/Dockerfile), and the
// embed directive below picks up whatever is present at build time.
package webapp

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"embed"
	"fmt"
	"io/fs"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
)

//go:embed all:dist
var distFS embed.FS

// file is what is prepared once at startup for each embedded file.
type file struct {
	hash string // for the ETag, as embed.FS has no modification times
	gz   []byte // nil if the file is only served uncompressed
}

// Handler returns an http.Handler serving the embedded SPA. Requests
// for a path that doesn't correspond to a real file (i.e. everything
// that isn't a built static asset) get index.html so the frontend's
// own client-side router handles it, except below /assets/, where a
// missing file is a 404.
func Handler() (http.Handler, error) {
	sub, err := fs.Sub(distFS, "dist")
	if err != nil {
		return nil, err
	}
	return newHandler(sub)
}

func newHandler(fsys fs.FS) (http.Handler, error) {
	files, err := loadFiles(fsys)
	if err != nil {
		return nil, err
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-cache")

		name := strings.TrimPrefix(r.URL.Path, "/")
		f, ok := files[name]
		isAsset := strings.HasPrefix(name, "assets/")
		switch {
		case !ok && isAsset:
			http.NotFound(w, r)
			return
		case !ok:
			name = "index.html"
			f = files[name]
		case isAsset:
			// Vite puts a content hash into these names.
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
		}

		if f.gz != nil {
			h.Set("Vary", "Accept-Encoding")
			// Ranges refer to the plain file, and ServeFileFS redirects /index.html to /.
			if r.Header.Get("Range") == "" && !strings.HasSuffix(r.URL.Path, "/index.html") && acceptsGzip(r) {
				h.Set("ETag", `"`+f.hash+`-gzip"`)
				h.Set("Content-Encoding", "gzip")
				// ServeContent leaves this out once Content-Encoding is set.
				h.Set("Content-Length", strconv.Itoa(len(f.gz)))
				http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(f.gz))
				return
			}
		}
		h.Set("ETag", `"`+f.hash+`"`)
		http.ServeFileFS(w, r, fsys, name)
	}), nil
}

func loadFiles(fsys fs.FS) (map[string]file, error) {
	files := map[string]file{}
	err := fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(fsys, name)
		if err != nil {
			return err
		}
		f := file{hash: fmt.Sprintf("%x", sha256.Sum256(data))}
		switch path.Ext(name) {
		case ".html", ".js", ".css", ".svg":
			var buf bytes.Buffer
			zw := gzip.NewWriter(&buf)
			if _, err := zw.Write(data); err != nil {
				return err
			}
			if err := zw.Close(); err != nil {
				return err
			}
			if buf.Len() < len(data) {
				f.gz = bytes.Clone(buf.Bytes())
			}
		}
		files[name] = f
		return nil
	})
	return files, err
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(strings.Join(r.Header.Values("Accept-Encoding"), ","), ",") {
		coding, param, hasParam := strings.Cut(part, ";")
		if !strings.EqualFold(strings.TrimSpace(coding), "gzip") {
			continue
		}
		if !hasParam {
			return true
		}
		q, err := strconv.ParseFloat(strings.TrimPrefix(strings.ToLower(strings.TrimSpace(param)), "q="), 64)
		return err == nil && q > 0
	}
	return false
}
