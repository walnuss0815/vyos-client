package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/walnuss0815/vyos-client/backend/internal/api"
	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/config"
	"github.com/walnuss0815/vyos-client/backend/internal/imageupdate"
	"github.com/walnuss0815/vyos-client/backend/internal/selfupgrade"
	"github.com/walnuss0815/vyos-client/backend/internal/servercert"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
	"github.com/walnuss0815/vyos-client/backend/internal/webapp"
)

func runServer() error {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))

	cfg, err := config.Load(nil)
	if err != nil {
		return err
	}
	warnSessionSecret(cfg, logger)
	if cfg.VyOSAPIURLUsesPlainHTTP {
		logger.Warn("VYOS_API_URL uses plain http://, not https://. This is expected for local "+
			"dev against the mock-vyos fixture, but a real VyOS API only serves HTTPS - if this "+
			"is pointed at a real router, requests will fail.", "vyos_api_url", cfg.VyOSAPIURL)
	}
	warnInvalidAdminHash(cfg, logger)
	if cfg.UIAdminVarsIgnored {
		logger.Warn("UI_ADMIN_USER/UI_ADMIN_PASSWORD_HASH are set but ignored because AUTH_MODE=" +
			config.AuthModeVyOSUsers + "; unset them, or set AUTH_MODE=" + config.AuthModeStatic +
			" if you intended to use the shared admin account.")
	}
	if !cfg.TLSEnabled {
		logger.Warn("TLS_ENABLED=false; serving plain HTTP. All traffic, including login " +
			"credentials and session cookies, is unencrypted on the wire. Only run this way " +
			"behind a trusted reverse proxy that terminates TLS, or on a fully isolated/trusted " +
			"network - see docs/security.md's TLS section.")
	}
	if cfg.TLSCertFilesIgnored {
		logger.Warn("TLS_CERT_FILE/TLS_KEY_FILE are set but ignored because TLS_ENABLED=false; " +
			"either unset TLS_ENABLED (or set it to true) to actually use that certificate, or " +
			"remove the cert/key vars if plain HTTP is intentional.")
	}
	if cfg.CookieSecureUnusualCombination {
		logger.Warn("COOKIE_SECURE=false while TLS_ENABLED=true; session/CSRF cookies will not " +
			"have the Secure flag despite this listener serving real HTTPS - almost certainly not " +
			"what you want. Unset COOKIE_SECURE (it already defaults to matching TLS_ENABLED) unless " +
			"this is intentional.")
	}
	if cfg.SelfUpgradeVarsIgnored {
		logger.Warn("SELF_UPGRADE_GITHUB_REPO or an invalid SELF_UPGRADE_CONTAINER_NAME is set but ignored " +
			"because SELF_UPGRADE_ENABLED is not true; set SELF_UPGRADE_ENABLED=true to actually " +
			"turn on the System > Upgrades page, or remove these vars if that's not intended.")
	}
	if cfg.SelfUpgradeEnabled {
		logger.Info("self-upgrade enabled", "container_name", cfg.SelfUpgradeContainerName, "github_repo", cfg.SelfUpgradeGitHubRepo)
	}
	logger.Info("auth mode", "mode", cfg.AuthMode)

	vyosClient, err := vyos.New(vyos.Config{
		BaseURL:            cfg.VyOSAPIURL,
		APIKey:             cfg.VyOSAPIKey,
		InsecureSkipVerify: cfg.VyOSAPIInsecureSkipVerify,
	})
	if err != nil {
		return fmt.Errorf("configuring vyos client: %w", err)
	}

	webappHandler, err := webapp.Handler()
	if err != nil {
		return fmt.Errorf("configuring webapp handler: %w", err)
	}

	// Only constructed (and only ever makes an outbound request) when
	// the operator has explicitly opted in - see
	// config.Config.SelfUpgradeEnabled's doc comment.
	var selfUpgradeGitHub *selfupgrade.Client
	if cfg.SelfUpgradeEnabled {
		selfUpgradeGitHub, err = selfupgrade.New(selfupgrade.Config{Repo: cfg.SelfUpgradeGitHubRepo})
		if err != nil {
			return fmt.Errorf("configuring self-upgrade client: %w", err)
		}
	}

	// A single LoginLimiter instance is shared between the
	// CredentialVerifier (which records failures/successes) and
	// Server.Limiter (which handleLogin consults before even
	// attempting verification). These must be the same instance, not
	// two independently-constructed limiters, or the failures
	// recorded inside Verify never affect the Allow check handleLogin
	// actually makes, silently disabling rate limiting.
	loginLimiter := auth.NewLoginLimiter()
	// 50 commits/confirms/imports per 5 minutes per authenticated
	// user - generous enough for normal interactive use (including
	// rapid iteration while testing a change), while still bounding a
	// runaway script or compromised session's ability to hammer
	// VyOS's own commit process, which has no rate limit of its own.
	// Not yet configurable - see docs/configuration-reference.md.
	commitLimiter := auth.NewRequestLimiter(50, 5*time.Minute)
	var verifier auth.CredentialVerifier
	switch cfg.AuthMode {
	case config.AuthModeStatic:
		verifier = auth.NewStaticVerifier(cfg.UIAdminUser, cfg.UIAdminPasswordHash, loginLimiter)
	case config.AuthModeVyOSUsers:
		// vyosClient itself is reused, not a new credential - see
		// docs/security.md for why this is safe (the API key already
		// grants full config access regardless of which UI user is
		// logged in).
		verifier = auth.NewVyOSUserVerifier(vyosClient, loginLimiter)
	}

	apiServer := &api.Server{
		VyOS:     vyosClient,
		Sessions: auth.NewSessionManager(cfg.SessionSecret),
		Verifier: verifier,
		Limiter:  loginLimiter,
		Logger:   logger,
		// Defaults to matching TLSEnabled (see config.Config.CookiesSecure's
		// doc comment for why, and for the COOKIE_SECURE override that
		// lets this diverge for a TLS-terminating reverse proxy in front).
		CookiesSecure:                cfg.CookiesSecure,
		SafeApplyDefaultSeconds:      cfg.SafeApplyDefaultSeconds,
		ConfigWarningsEnabled:        cfg.ConfigWarningsEnabled,
		StaticLogin:                  cfg.AuthMode == config.AuthModeStatic,
		Version:                      version,
		SelfUpgradeEnabled:           cfg.SelfUpgradeEnabled,
		SelfUpgradeContainerName:     cfg.SelfUpgradeContainerName,
		SelfUpgradeGitHub:            selfUpgradeGitHub,
		CommitLimiter:                commitLimiter,
		ContainerUpdateChecksEnabled: cfg.ContainerUpdateChecksEnabled,
		// Unlike selfUpgradeGitHub above, this takes no per-deployment
		// configuration to build - constructed unconditionally, but
		// never actually contacts a registry unless
		// ContainerUpdateChecksEnabled is true (see
		// handleCheckContainerImageUpdate).
		ImageRegistry:      imageupdate.NewClient(imageupdate.Config{}),
		FileBrowserEnabled: cfg.FileBrowserEnabled,
		Options:            api.NewRouterOptions(vyosClient, logger),
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Before the certificate, which can wait for VyOS for a while.
	go apiServer.Options.Run(ctx)
	go apiServer.WatchImageInstall(ctx)

	hsts := func() bool { return false }
	var tlsConfig *tls.Config
	if cfg.TLSEnabled {
		certificate, err := serverCertificate(ctx, cfg, vyosClient, logger)
		if err != nil {
			return err
		}
		if ctx.Err() != nil {
			return nil
		}
		apiServer.Certificate = certificate
		hsts = func() bool { return !certificate.SelfSigned() }
		tlsConfig = &tls.Config{GetCertificate: certificate.GetCertificate, MinVersion: tls.VersionTLS12}
	}

	mux := http.NewServeMux()
	apiHandler := apiServer.Routes()
	// apiHandler's own internal router (api.Server.Routes) already
	// matches "GET /healthz" itself, alongside every "POST /api/...".
	// It's mounted at both prefixes here so this outer router's table
	// stays self-documenting about which paths are backend routes at
	// all, rather than relying on a reader to know that /healthz is
	// secretly handled by the same handler as /api/.
	mux.Handle("/api/", apiHandler)
	mux.Handle("/healthz", apiHandler)
	mux.Handle("/", webappHandler)

	// Wraps EVERYTHING this process serves - the API's own JSON
	// responses and the embedded SPA's HTML/asset responses alike -
	// unlike requestLogger (applied only inside api.Server.Routes,
	// covering /api/ and /healthz), since these headers matter most
	// on the actual HTML document response, which webappHandler
	// serves directly on this outer mux.
	handler := api.SecurityHeaders(hsts)(mux)

	srv := &http.Server{
		Addr:      cfg.ListenAddr,
		Handler:   handler,
		TLSConfig: tlsConfig,
		// Bounds every phase of a connection's lifecycle: a slow or
		// malicious client can't hold a connection open indefinitely
		// during header-read, response-write, or idle-keepalive.
		// ReadHeaderTimeout alone (the only one previously set) only
		// covers the first of these. ReadTimeout also bounds a slow
		// request body; HTTP/1 clears the read deadline once the body
		// has been read, so long-running handlers are unaffected.
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		// Anybody can send headers. The default is 1 MiB for each connection.
		MaxHeaderBytes: 32 << 10,
	}

	errCh := make(chan error, 1)
	go func() {
		scheme := "https"
		if !cfg.TLSEnabled {
			scheme = "http"
		}
		logger.Info("starting server", "addr", cfg.ListenAddr, "scheme", scheme, "vyos_api_url", cfg.VyOSAPIURL)
		if cfg.TLSEnabled {
			errCh <- srv.ListenAndServeTLS("", "")
		} else {
			errCh <- srv.ListenAndServe()
		}
	}()

	select {
	case err := <-errCh:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("server error: %w", err)
		}
	case <-ctx.Done():
		logger.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("shutdown: %w", err)
		}
	}
	return nil
}

func warnSessionSecret(cfg *config.Config, logger *slog.Logger) {
	if cfg.SessionSecretIsPublished {
		logger.Warn("SESSION_SECRET is an example value from this project's documentation or scripts, " +
			"so anyone could forge a login with it. It is ignored, and a random one was generated for " +
			"this run. All sessions will be invalidated on the next restart. Set SESSION_SECRET to the " +
			"output of `openssl rand -hex 32`.")
	} else if cfg.SessionSecretIsEphemeral {
		logger.Warn("SESSION_SECRET not set; a random one was generated for this run. " +
			"All sessions will be invalidated on the next restart. Set SESSION_SECRET explicitly for session persistence across restarts.")
	}
}

// warnInvalidAdminHash only warns, never fails startup, so an existing
// deployment keeps starting; every login then fails until it is fixed.
func warnInvalidAdminHash(cfg *config.Config, logger *slog.Logger) {
	if cfg.AuthMode != config.AuthModeStatic {
		return
	}
	if _, err := bcrypt.Cost([]byte(cfg.UIAdminPasswordHash)); err != nil {
		logger.Warn("UI_ADMIN_PASSWORD_HASH is not a valid bcrypt hash, so every login will fail. " +
			"Generate one with `vyos-client hash-password`; in a Docker Compose .env file every " +
			"`$` in the hash must be written as `$$`.")
	}
}

func serverCertificate(ctx context.Context, cfg *config.Config, api servercert.VyOS, logger *slog.Logger) (*servercert.Source, error) {
	if cfg.TLSCertFile != "" && cfg.TLSKeyFile != "" {
		return servercert.FromFiles(cfg.TLSCertFile, cfg.TLSKeyFile)
	}
	if cfg.TLSCertFile != "" || cfg.TLSKeyFile != "" {
		logger.Warn("only one of TLS_CERT_FILE/TLS_KEY_FILE is set; both are required to use your " +
			"own certificate, so it is ignored.")
	}
	return servercert.New(ctx, api, cfg.TLSPKICertificate, cfg.SessionSecret, logger)
}
