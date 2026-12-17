package http

import (
	"testing"

	"tempmail/internal/config"
)

func TestNewRouterDoesNotPanic(t *testing.T) {
	cfg := &config.Config{
		Port:                "8080",
		InternalAPISecret:   "test-secret",
		RateLimit:           500,
		RateWindow:          60,
		PublicRegisterLimit:  5,
		PublicRegisterWindow: 3600,
		PublicStatsLimit:     120,
		PublicStatsWindow:    60,
	}
	r := NewRouter(cfg, nil, nil, nil)
	if r == nil {
		t.Fatal("expected non-nil router")
	}
}
