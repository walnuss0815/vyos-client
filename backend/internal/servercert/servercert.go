// Package servercert chooses the certificate of the app's own HTTPS listener
// and keeps it across restarts, without storing anything itself: it comes from
// files, from the PKI of VyOS, or is derived from SESSION_SECRET.
package servercert

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sync/atomic"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const (
	// maxWait is how long to wait for VyOS, whose API starts after the
	// containers do.
	maxWait       = time.Minute
	retryInterval = 2 * time.Second
	// checkInterval has to be short enough for a certificate that was
	// replaced by hand. VyOS doesn't tell anyone about a renewal.
	checkInterval = time.Hour
	// maxRetryInterval is for when VyOS still didn't answer after maxWait.
	maxRetryInterval = time.Minute
)

type current struct {
	cert    *tls.Certificate
	fromPKI bool
	// changes is set if the certificate is new after every start.
	changes bool
	// missing is set if the PKI certainly has no entry.
	missing bool
}

// Source provides the certificate. Its methods are safe for concurrent use.
type Source struct {
	api     VyOS
	name    string
	logger  *slog.Logger
	current atomic.Pointer[current]
}

// FromFiles uses a certificate that is mounted into the container.
func FromFiles(certFile, keyFile string) (*Source, error) {
	cert, err := tls.LoadX509KeyPair(certFile, keyFile)
	if err != nil {
		return nil, fmt.Errorf("loading TLS certificate: %w", err)
	}
	s := &Source{}
	s.current.Store(&current{cert: &cert})
	return s, nil
}

// New returns the certificate `pki certificate <name>` of VyOS, or a
// self-signed one if there is none. It waits for VyOS for a while, and
// follows changes of the entry until ctx is done.
func New(ctx context.Context, api VyOS, name string, sessionSecret []byte, logger *slog.Logger) (*Source, error) {
	return newSource(ctx, api, name, sessionSecret, logger, maxWait, retryInterval, checkInterval)
}

func newSource(ctx context.Context, api VyOS, name string, sessionSecret []byte, logger *slog.Logger, wait, retry, check time.Duration) (*Source, error) {
	s := &Source{api: api, name: name, logger: logger.With("pki_certificate", name)}

	waitCtx, cancel := context.WithTimeout(ctx, wait)
	defer cancel()
	cert, err := readPKI(waitCtx, api, name)
	if !settled(err) {
		s.logger.Info("waiting for VyOS to read the TLS certificate", "reason", err)
	}
	for !settled(err) && sleep(waitCtx, retry) {
		cert, err = readPKI(waitCtx, api, name)
	}

	if err == nil {
		s.logger.Info("using the TLS certificate from the VyOS PKI")
		s.current.Store(&current{cert: cert, fromPKI: true})
	} else {
		if !errors.Is(err, errMissing) {
			s.logger.Warn("can't use the TLS certificate from the VyOS PKI", "error", err)
		}
		fallback, genErr := s.selfSigned(sessionSecret)
		if genErr != nil {
			return nil, genErr
		}
		fallback.missing = errors.Is(err, errMissing)
		s.current.Store(fallback)
	}

	go s.follow(ctx, settled(err), check)
	return s, nil
}

func (s *Source) selfSigned(sessionSecret []byte) (*current, error) {
	if canDerive(sessionSecret) {
		if cert, err := derive(sessionSecret); err == nil {
			s.logger.Info("using a self-signed TLS certificate that stays the same as long as SESSION_SECRET does")
			return &current{cert: cert}, nil
		}
	}
	s.logger.Warn("using a new self-signed TLS certificate, so browsers warn again after every restart. To keep it, " +
		"set SESSION_SECRET to the output of `openssl rand -hex 32`, or add a certificate to the VyOS PKI")
	cert, err := random()
	return &current{cert: cert, changes: true}, err
}

// settled reports whether trying again soon can't change the result.
func settled(err error) bool {
	return err == nil || errors.Is(err, errMissing) || errors.Is(err, errUnusable)
}

func sleep(ctx context.Context, d time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(d):
		return true
	}
}

func (s *Source) follow(ctx context.Context, isSettled bool, check time.Duration) {
	for {
		interval := check
		if !isSettled {
			interval = min(check, maxRetryInterval)
		}
		if !sleep(ctx, interval) {
			return
		}
		isSettled = s.refresh(ctx, isSettled)
	}
}

// refresh keeps the current certificate unless there is another usable one.
// It returns whether to wait for the next regular check.
func (s *Source) refresh(ctx context.Context, wasSettled bool) bool {
	now := s.current.Load()
	if now.fromPKI {
		// Without the key, as long as nothing has changed.
		out, err := s.api.Show(ctx, []string{"pki", "certificate", s.name, "pem", "full-chain"})
		if err == nil && slices.EqualFunc(chainOf([]byte(out)), now.cert.Certificate, bytes.Equal) {
			return true
		}
	}

	cert, err := readPKI(ctx, s.api, s.name)
	switch {
	case ctx.Err() != nil:
	case err == nil:
		if !slices.EqualFunc(cert.Certificate, now.cert.Certificate, bytes.Equal) {
			s.logger.Info("the TLS certificate was replaced by the one from the VyOS PKI")
		}
		s.current.Store(&current{cert: cert, fromPKI: true})
	case now.fromPKI:
		s.logger.Warn("keeping the current TLS certificate", "error", err)
		return true
	case errors.Is(err, errMissing):
		s.current.Store(&current{cert: now.cert, changes: now.changes, missing: true})
	case wasSettled || settled(err):
		s.logger.Warn("can't use the TLS certificate from the VyOS PKI", "error", err)
		s.current.Store(&current{cert: now.cert, changes: now.changes})
	}
	return settled(err)
}

// GetCertificate is for tls.Config.
func (s *Source) GetCertificate(*tls.ClientHelloInfo) (*tls.Certificate, error) {
	return s.current.Load().cert, nil
}

// SelfSigned reports whether browsers can't trust the certificate by
// themselves.
func (s *Source) SelfSigned() bool {
	leaf := s.current.Load().cert.Leaf
	return bytes.Equal(leaf.RawIssuer, leaf.RawSubject)
}

// Name is the name of the PKI entry, or empty if the certificate comes from
// files.
func (s *Source) Name() string {
	return s.name
}

// NameToKeep is the name of the PKI entry that would keep the current
// certificate, or empty if there is already one, or no need for it. A derived
// certificate has none: its copy would outlive a leaked SESSION_SECRET.
func (s *Source) NameToKeep() string {
	if now := s.current.Load(); !now.changes || !now.missing {
		return ""
	}
	return s.name
}

// OpsToKeep returns the changes that create the PKI entry. The caller makes
// sure that there is none. It returns none if the certificate stays the same
// anyway.
func (s *Source) OpsToKeep() ([]vyos.ConfigOp, error) {
	now := s.current.Load()
	if !now.changes {
		return nil, nil
	}
	key, err := x509.MarshalPKCS8PrivateKey(now.cert.PrivateKey)
	if err != nil {
		return nil, fmt.Errorf("encoding key: %w", err)
	}
	encode := base64.StdEncoding.EncodeToString
	return []vyos.ConfigOp{
		{Op: vyos.OpSet, Path: []string{"pki", "certificate", s.name, "certificate"}, Value: encode(now.cert.Certificate[0])},
		{Op: vyos.OpSet, Path: []string{"pki", "certificate", s.name, "private", "key"}, Value: encode(key)},
	}, nil
}
