package webapp

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
)

const immutable = "public, max-age=31536000, immutable"

var testFiles = fstest.MapFS{
	"index.html":           {Data: []byte("<!doctype html>" + strings.Repeat("<p>app</p>", 100))},
	"favicon.svg":          {Data: []byte("<svg>" + strings.Repeat("<g></g>", 100) + "</svg>")},
	"assets/app-abc.js":    {Data: []byte(strings.Repeat("console.log(1);", 100))},
	"assets/app-abc.css":   {Data: []byte(strings.Repeat("a{color:red}", 100))},
	"assets/tiny-abc.js":   {Data: []byte("1")},
	"assets/font-abc.woff": {Data: bytes.Repeat([]byte("wOFF"), 100)},
}

func request(t *testing.T, method, target string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	h, err := newHandler(testFiles)
	if err != nil {
		t.Fatalf("newHandler: %v", err)
	}
	r := httptest.NewRequest(method, target, nil)
	for k, v := range headers {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func wantHeader(t *testing.T, w *httptest.ResponseRecorder, key, want string) {
	t.Helper()
	if got := w.Header().Get(key); got != want {
		t.Errorf("%s = %q, want %q", key, got, want)
	}
}

func TestHandler_CompressedAndPlain(t *testing.T) {
	tests := []struct {
		target, file, contentType, cacheControl string
		compressed                              bool
	}{
		{"/", "index.html", "text/html; charset=utf-8", "no-cache", true},
		{"/firewall/zones", "index.html", "text/html; charset=utf-8", "no-cache", true},
		{"/favicon.svg", "favicon.svg", "image/svg+xml", "no-cache", true},
		{"/assets/app-abc.js", "assets/app-abc.js", "text/javascript; charset=utf-8", immutable, true},
		{"/assets/app-abc.css", "assets/app-abc.css", "text/css; charset=utf-8", immutable, true},
		{"/assets/tiny-abc.js", "assets/tiny-abc.js", "text/javascript; charset=utf-8", immutable, false},
		{"/assets/font-abc.woff", "assets/font-abc.woff", "font/woff", immutable, false},
	}
	for _, tt := range tests {
		for _, encoding := range []string{"", "gzip"} {
			for _, method := range []string{http.MethodGet, http.MethodHead} {
				t.Run(method+" "+tt.target+" "+encoding, func(t *testing.T) {
					w := request(t, method, tt.target, map[string]string{"Accept-Encoding": encoding})
					if w.Code != http.StatusOK {
						t.Fatalf("status = %d, want 200", w.Code)
					}
					wantHeader(t, w, "Content-Type", tt.contentType)
					wantHeader(t, w, "Cache-Control", tt.cacheControl)

					wantVary, wantEncoding := "", ""
					if tt.compressed {
						wantVary, wantEncoding = "Accept-Encoding", encoding
					}
					wantHeader(t, w, "Vary", wantVary)
					wantHeader(t, w, "Content-Encoding", wantEncoding)

					if method == http.MethodHead {
						if w.Body.Len() != 0 {
							t.Errorf("HEAD answered with a body of %d bytes", w.Body.Len())
						}
						get := request(t, http.MethodGet, tt.target, map[string]string{"Accept-Encoding": encoding})
						wantHeader(t, w, "Content-Length", strconv.Itoa(get.Body.Len()))
						return
					}
					wantHeader(t, w, "Content-Length", strconv.Itoa(w.Body.Len()))
					want := testFiles[tt.file].Data
					var body io.Reader = w.Body
					if wantEncoding == "gzip" {
						if w.Body.Len() >= len(want) {
							t.Errorf("compressed size %d is not below %d", w.Body.Len(), len(want))
						}
						zr, err := gzip.NewReader(w.Body)
						if err != nil {
							t.Fatalf("gzip.NewReader: %v", err)
						}
						body = zr
					}
					got, err := io.ReadAll(body)
					if err != nil {
						t.Fatalf("reading body: %v", err)
					}
					if !bytes.Equal(got, want) {
						t.Errorf("body differs from %s", tt.file)
					}
				})
			}
		}
	}
}

func TestHandler_Revalidation(t *testing.T) {
	etags := map[string]bool{}
	for _, encoding := range []string{"", "gzip"} {
		first := request(t, http.MethodGet, "/", map[string]string{"Accept-Encoding": encoding})
		etag := first.Header().Get("ETag")
		if etag == "" || etags[etag] {
			t.Fatalf("ETag %q is missing or shared between the compressed and plain file", etag)
		}
		etags[etag] = true

		again := request(t, http.MethodGet, "/", map[string]string{"Accept-Encoding": encoding, "If-None-Match": etag})
		if again.Code != http.StatusNotModified || again.Body.Len() != 0 {
			t.Errorf("status = %d with %d bytes, want an empty 304", again.Code, again.Body.Len())
		}
		wantHeader(t, again, "Cache-Control", "no-cache")
		wantHeader(t, again, "Vary", "Accept-Encoding")
	}
}

func TestHandler_RangeUsesPlainFile(t *testing.T) {
	w := request(t, http.MethodGet, "/assets/app-abc.js", map[string]string{"Accept-Encoding": "gzip", "Range": "bytes=0-6"})
	if w.Code != http.StatusPartialContent || w.Body.String() != "console" {
		t.Errorf("got %d %q, want 206 \"console\"", w.Code, w.Body.String())
	}
	wantHeader(t, w, "Content-Encoding", "")
	wantHeader(t, w, "Vary", "Accept-Encoding")
}

func TestHandler_MissingAsset(t *testing.T) {
	for _, target := range []string{"/assets/old-123.js", "/assets/"} {
		w := request(t, http.MethodGet, target, map[string]string{"Accept-Encoding": "gzip"})
		if w.Code != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404", target, w.Code)
		}
		wantHeader(t, w, "Cache-Control", "no-cache")
	}
}

func TestHandler_IndexRedirects(t *testing.T) {
	w := request(t, http.MethodGet, "/index.html", map[string]string{"Accept-Encoding": "gzip"})
	if w.Code != http.StatusMovedPermanently {
		t.Errorf("status = %d, want 301", w.Code)
	}
	wantHeader(t, w, "Location", "./")
	wantHeader(t, w, "Content-Encoding", "")
}

func TestHandler_EmbeddedFiles(t *testing.T) {
	h, err := Handler()
	if err != nil {
		t.Fatalf("Handler: %v", err)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "<html") {
		t.Errorf("got %d %q, want the start page", w.Code, w.Body.String())
	}
}

func TestAcceptsGzip(t *testing.T) {
	tests := []struct {
		header string
		want   bool
	}{
		{"", false},
		{"gzip", true},
		{"GZIP", true},
		{"gzip, deflate, br, zstd", true},
		{"br;q=1.0, gzip;q=0.8, *;q=0.1", true},
		{"deflate , gzip ; Q=0.5", true},
		{"gzip;q=0", false},
		{"gzip; q=0.000", false},
		{"gzip;q=0, *", false},
		{"gzip;q=nope", false},
		{"br", false},
		{"identity", false},
		{"notgzip", false},
	}
	for _, tt := range tests {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.Header.Set("Accept-Encoding", tt.header)
		if got := acceptsGzip(r); got != tt.want {
			t.Errorf("acceptsGzip(%q) = %v, want %v", tt.header, got, tt.want)
		}
	}
}
