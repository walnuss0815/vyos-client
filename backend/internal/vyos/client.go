package vyos

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

// Config configures a Client.
type Config struct {
	// BaseURL is the base URL of the VyOS HTTPS API, e.g.
	// "https://127.0.0.1". No trailing slash.
	BaseURL string
	// APIKey is the plaintext key configured via
	// `set service https api keys id <id> key <key>`.
	APIKey string
	// InsecureSkipVerify disables TLS certificate verification, for
	// VyOS's auto-generated self-signed certificate. Only safe if
	// BaseURL points at the router this runs on; defaults to false.
	InsecureSkipVerify bool
	// Timeout bounds every individual HTTP call. Defaults to 30s.
	Timeout time.Duration
	// HTTPClient, if set, overrides the client constructed from the
	// other fields (mainly for tests).
	HTTPClient *http.Client
}

// Client is a minimal REST client for the VyOS HTTPS API. It only
// implements the endpoints this application needs; see routers.go in
// vyos-1x for the full surface.
type Client struct {
	baseURL    string
	apiKey     string
	httpClient *http.Client
	gate       commitGate
	// timerDueUntil is set after a change with a timer that VyOS commits in the
	// background, as Unix time in nanoseconds: nothing shows the timer yet.
	timerDueUntil atomic.Int64
}

// New constructs a Client from cfg.
func New(cfg Config) (*Client, error) {
	if cfg.BaseURL == "" {
		return nil, fmt.Errorf("vyos: BaseURL is required")
	}
	if cfg.APIKey == "" {
		return nil, fmt.Errorf("vyos: APIKey is required")
	}

	httpClient := cfg.HTTPClient
	if httpClient == nil {
		timeout := cfg.Timeout
		if timeout == 0 {
			timeout = 30 * time.Second
		}
		//nolint:gosec // InsecureSkipVerify is an explicit, documented opt-in.
		transport := &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: cfg.InsecureSkipVerify},
		}
		httpClient = &http.Client{Timeout: timeout, Transport: transport, CheckRedirect: refuseUnsafeRedirect}
	}

	return &Client{
		baseURL:    strings.TrimRight(cfg.BaseURL, "/"),
		apiKey:     cfg.APIKey,
		httpClient: httpClient,
	}, nil
}

// Endpoint is the host of the VyOS API, without anything else of its URL, and its
// port. Both are empty if the URL has none.
func (c *Client) Endpoint() (host string, port int) {
	u, err := url.Parse(c.baseURL)
	if err != nil {
		return "", 0
	}
	port, err = strconv.Atoi(u.Port())
	if err != nil {
		port = 443
		if u.Scheme == "http" {
			port = 80
		}
	}
	return u.Hostname(), port
}

// withTimeout returns an *http.Client sharing this Client's own
// Transport (TLS config, connection pooling, etc.) but with timeout in
// place of the Timeout it was configured with. Every long-running
// operation this Client supports (log fetches, container/system image
// pull/add/delete) needs its own, individually-tuned timeout distinct
// from the ~30s default that's right for this app's other, fast/
// well-bounded calls - this is the one place that pattern is built,
// instead of five separate call sites each constructing their own
// otherwise-identical *http.Client.
func (c *Client) withTimeout(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout, Transport: c.httpClient.Transport, CheckRedirect: refuseUnsafeRedirect}
}

// maxRedirects matches net/http's own default limit.
const maxRedirects = 10

// refuseUnsafeRedirect only lets a redirect stay on the original
// host (e.g. a reverse proxy's 307/308 in front of VyOS) and never
// downgrade https to http. Every request carries the API key in its
// body, which Go replays on 307/308, so following a redirect anywhere
// else would hand the key to that host.
func refuseUnsafeRedirect(req *http.Request, via []*http.Request) error {
	if len(via) >= maxRedirects {
		return fmt.Errorf("vyos: stopped after %d redirects", maxRedirects)
	}
	first := via[0].URL
	if !strings.EqualFold(req.URL.Hostname(), first.Hostname()) {
		return fmt.Errorf("vyos: refusing redirect to a different host (%s)", req.URL.Hostname())
	}
	if first.Scheme == "https" && req.URL.Scheme != "https" {
		return fmt.Errorf("vyos: refusing redirect from https to %s", req.URL.Scheme)
	}
	return nil
}

// maxErrorMessageBytes caps how much of an unparseable response body
// is echoed back in an error message.
const maxErrorMessageBytes = 512

// ConfigTimeout bounds /configure and /config-file calls. A commit can
// legitimately outlast the default timeout, but must stay under the
// server's 60s WriteTimeout so the caller still gets a clean error.
const ConfigTimeout = 55 * time.Second

// doConfig is do with ConfigTimeout, for /configure and /config-file. What
// changes something has to call it inside of commit.
func (c *Client) doConfig(ctx context.Context, endpoint string, payload any, out any) error {
	req, err := c.newRequest(ctx, endpoint, payload)
	if err != nil {
		return err
	}
	timeout := ConfigTimeout
	if limit, ok := ctx.Value(commitLimitKey{}).(time.Duration); ok {
		timeout = limit
	}
	respBody, statusCode, err := send(c.withTimeout(timeout), req, endpoint)
	if err != nil {
		return err
	}
	return decodeEnvelope(respBody, statusCode, out)
}

// commitLimitKey is for the timeout of requests that commit doesn't wait for. It
// also marks reads that are part of a commit, which would wait for themselves.
type commitLimitKey struct{}

// commit runs change, which sends one or more requests to VyOS that change,
// save or load the configuration, and returns what VyOS says to it. Others wait
// meanwhile, on versions that crash otherwise also reads. Only the confirmation
// of a commit never waits: losing that would undo the change, and VyOS doesn't
// handle it at the same time as a read.
//
// VyOS goes on with a commit if nobody waits for its answer any more, so the
// requests and the gate do too.
func (c *Client) commit(ctx context.Context, endpoint string, change func(context.Context) (string, error)) (string, error) {
	started := time.Now()
	if !c.gate.isVersionKnown() {
		// If this fails, the gate counts on the bug.
		infoCtx, cancel := context.WithTimeout(ctx, versionTimeout)
		_, _ = c.infoWith(infoCtx, send)
		cancel()
	}
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		// Not the error of a timeout, after which the change can be applied.
		return "", fmt.Errorf("vyos: calling %s: %w", endpoint, ErrCommitRunning)
	}
	leave, err := c.gate.enter(ctx, true, commitQueueWait)
	if err != nil {
		return "", fmt.Errorf("vyos: calling %s: %w", endpoint, err)
	}
	type answer struct {
		message string
		err     error
	}
	done := make(chan answer, 1)
	go func() {
		defer leave()
		work, cancel := context.WithTimeout(context.WithoutCancel(ctx), maxCommitTime)
		defer cancel()
		message, err := change(context.WithValue(work, commitLimitKey{}, maxCommitTime))
		done <- answer{message, err}
	}()
	timeout := time.NewTimer(ConfigTimeout - time.Since(started))
	defer timeout.Stop()
	select {
	case a := <-done:
		return a.message, a.err
	case <-ctx.Done():
		return "", fmt.Errorf("vyos: calling %s: %w", endpoint, ctx.Err())
	case <-timeout.C:
		return "", fmt.Errorf("vyos: calling %s: %w", endpoint, context.DeadlineExceeded)
	}
}

// versionTimeout bounds the question for the version before the first commit.
const versionTimeout = 5 * time.Second

// sendRead is send for everything that isn't a commit. On versions that crash
// otherwise, it waits for a running commit. The time counts for the timeout.
func (c *Client) sendRead(httpClient *http.Client, req *http.Request, endpoint string) ([]byte, int, error) {
	return c.sendReadWith(send, httpClient, req, endpoint)
}

// sendReadWith is sendRead with one of the ways to send a request.
func (c *Client) sendReadWith(send sender, httpClient *http.Client, req *http.Request, endpoint string) ([]byte, int, error) {
	_, isPartOfCommit := req.Context().Value(commitLimitKey{}).(time.Duration)
	if isPartOfCommit || !c.gate.readsHaveToWait() {
		return send(httpClient, req, endpoint)
	}
	ctx, started := req.Context(), time.Now()
	wait := commitQueueWait
	if httpClient.Timeout > 0 {
		wait = min(wait, httpClient.Timeout)
	}
	leave, err := c.gate.enter(ctx, false, wait)
	if err != nil {
		return nil, 0, fmt.Errorf("vyos: calling %s: %w", endpoint, err)
	}
	if httpClient.Timeout > 0 {
		rest := *httpClient
		rest.Timeout = max(time.Millisecond, httpClient.Timeout-time.Since(started))
		httpClient = &rest
	}

	type answer struct {
		body       []byte
		statusCode int
		err        error
	}
	answers := make(chan answer, 1)
	go func() {
		defer leave()
		// VyOS goes on with a read if the client goes away, so a commit still
		// has to wait for it.
		body, statusCode, err := send(httpClient, req.WithContext(context.WithoutCancel(ctx)), endpoint)
		answers <- answer{body, statusCode, err}
	}()
	select {
	case a := <-answers:
		return a.body, a.statusCode, a.err
	case <-ctx.Done():
		return nil, 0, fmt.Errorf("vyos: calling %s: %w", endpoint, ctx.Err())
	}
}

// do POSTs payload (already a struct that will be JSON-encoded into the
// "data" multipart field) to endpoint and decodes the response envelope
// into out (which may be nil if the caller doesn't care about the data
// field), using this Client's default HTTP client/timeout.
func (c *Client) do(ctx context.Context, endpoint string, payload any, out any) error {
	return c.doWithClient(ctx, c.httpClient, endpoint, payload, out)
}

// doWithClient is do, but with the *http.Client to use made an
// explicit parameter instead of always using c.httpClient - see
// ShowWithTimeout's doc comment for why a caller would ever want a
// different one (a longer timeout for one specific kind of request,
// without changing every other call this Client makes).
func (c *Client) doWithClient(ctx context.Context, httpClient *http.Client, endpoint string, payload any, out any) error {
	req, err := c.newRequest(ctx, endpoint, payload)
	if err != nil {
		return err
	}
	respBody, statusCode, err := c.sendRead(httpClient, req, endpoint)
	if err != nil {
		return err
	}
	return decodeEnvelope(respBody, statusCode, out)
}

func (c *Client) newRequest(ctx context.Context, endpoint string, payload any) (*http.Request, error) {
	dataJSON, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("vyos: encoding request: %w", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	if err := writer.WriteField("data", string(dataJSON)); err != nil {
		return nil, fmt.Errorf("vyos: building request: %w", err)
	}
	if err := writer.WriteField("key", c.apiKey); err != nil {
		return nil, fmt.Errorf("vyos: building request: %w", err)
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("vyos: building request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+endpoint, body)
	if err != nil {
		return nil, fmt.Errorf("vyos: building request: %w", err)
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	return req, nil
}

// maxResponseBodyBytes caps how much of any single VyOS API response
// this client will read into memory, as a defense-in-depth backstop
// independent of this package's own, deliberately generous per-command
// truncation limits (maxFileViewContentBytes, ShowLogTail's maxLines) -
// those bound what gets *returned* to the caller, but do nothing to
// bound what io.ReadAll itself pulls into memory in the first place,
// since VyOS's own op-mode commands like `show file`/`show log` have
// no size limit of their own at all. Comfortably above any legitimate
// response this app expects (config trees and op-mode text output are
// normally well under a few MB) while still bounding the worst case -
// a misbehaving/compromised upstream, or a pathologically large file/
// log dump - to a fixed, predictable ceiling rather than "as much as
// the router feels like sending."
const maxResponseBodyBytes = 64 * 1024 * 1024

// send performs req against httpClient and returns its raw response
// body alongside the HTTP status code, wrapping transport/read errors
// with which endpoint they came from (for do and Info, whose own error
// messages otherwise wouldn't say which call failed). A package-level
// function rather than a Client method since it doesn't need anything
// from Client beyond the http.Client already passed in explicitly -
// doWithClient/Info both call this with whichever client applies.
func send(httpClient *http.Client, req *http.Request, endpoint string) ([]byte, int, error) {
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, 0, fmt.Errorf("vyos: calling %s: %w", endpoint, err)
	}
	defer func() { _ = resp.Body.Close() }()

	respBody, err := readBody(resp.Body, endpoint)
	if err != nil {
		return nil, 0, err
	}
	return respBody, resp.StatusCode, nil
}

// readBody reads a response of endpoint, as far as maxResponseBodyBytes.
func readBody(body io.Reader, endpoint string) ([]byte, error) {
	// +1 so a response that's *exactly* at the limit isn't
	// indistinguishable from one that got silently truncated - if
	// ReadAll returns exactly maxResponseBodyBytes+1 bytes, the real
	// response was at least that large and got cut short.
	limited := io.LimitReader(body, maxResponseBodyBytes+1)
	respBody, err := io.ReadAll(limited)
	if err != nil {
		return nil, fmt.Errorf("vyos: reading response from %s: %w", endpoint, err)
	}
	if len(respBody) > maxResponseBodyBytes {
		return nil, fmt.Errorf("vyos: response from %s exceeded %d bytes, aborting read", endpoint, maxResponseBodyBytes)
	}
	return respBody, nil
}

// decodeEnvelope parses VyOS's {"success": bool, "data": ..., "error":
// "..."} response envelope, translating a non-success response into an
// *APIError, and decoding the "data" field into out (which may be nil
// if the caller doesn't care about it). Shared by do and Info, which
// otherwise duplicated this parsing nearly identically.
func decodeEnvelope(respBody []byte, statusCode int, out any) error {
	var env Envelope
	if err := json.Unmarshal(respBody, &env); err != nil {
		msg := string(respBody)
		if len(msg) > maxErrorMessageBytes {
			msg = strings.ToValidUTF8(msg[:maxErrorMessageBytes], "") + "…"
		}
		return &APIError{StatusCode: statusCode, Message: fmt.Sprintf("malformed response: %s", msg)}
	}

	if !env.Success {
		msg := env.Error
		if msg == "" {
			msg = "unknown error"
		}
		return &APIError{StatusCode: statusCode, Message: msg}
	}

	if out != nil && len(env.Data) > 0 {
		// env.Data is already raw JSON (see Envelope's doc comment) -
		// decode it directly into the caller's concrete type, no
		// intermediate any/re-marshal round trip needed. Unmarshaling
		// a literal `null` here (an explicit "data": null response) is
		// a harmless no-op, equivalent to skipping it as the old
		// env.Data != nil check did.
		if err := json.Unmarshal(env.Data, out); err != nil {
			return fmt.Errorf("vyos: decoding response data: %w", err)
		}
	}

	return nil
}
