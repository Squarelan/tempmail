package worker

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"tempmail/internal/model"
	"tempmail/internal/store"
)

const mxWorkerConcurrency = 5

// RunMXVerifier 带超时控制与有界并发 Worker Pool 的 MX 域名验证与健康巡检
func RunMXVerifier(ctx context.Context, db *store.Store, defaultIP, defaultHostname string) {
	pendingTicker := time.NewTicker(30 * time.Second)
	recheckTicker := time.NewTicker(6 * time.Hour)
	defer pendingTicker.Stop()
	defer recheckTicker.Stop()

	slog.Info("mx verifier started", "pending_interval", "30s", "recheck_interval", "6h", "concurrency", mxWorkerConcurrency)

	for {
		select {
		case <-ctx.Done():
			slog.Info("mx verifier stopped")
			return
		case <-pendingTicker.C:
			checkPendingBatch(ctx, db, defaultIP, defaultHostname)
		case <-recheckTicker.C:
			recheckActiveBatch(ctx, db, defaultIP, defaultHostname)
		}
	}
}

func checkPendingBatch(ctx context.Context, db *store.Store, defaultIP, defaultHostname string) {
	pending, err := db.ListPendingDomains(ctx)
	if err != nil {
		slog.Error("list pending domains failed", "err", err)
		return
	}
	if len(pending) == 0 {
		return
	}

	serverIP := db.GetSMTPServerIP(ctx, defaultIP)
	hostname := db.GetSMTPHostname(ctx, defaultHostname)

	runBounded(ctx, pending, func(d model.Domain) {
		matched, _, status := store.CheckDomainMX(ctx, d.Domain, serverIP, hostname)
		_ = db.TouchDomainCheckTime(ctx, d.ID)
		if matched {
			if err := db.PromoteDomainToActive(ctx, d.ID); err != nil {
				slog.Error("promote domain failed", "domain", d.Domain, "err", err)
			} else {
				slog.Info("domain mx verified and activated", "domain", d.Domain)
			}
		} else {
			slog.Debug("domain mx pending", "domain", d.Domain, "status", status)
		}
	})
}

func recheckActiveBatch(ctx context.Context, db *store.Store, defaultIP, defaultHostname string) {
	active, err := db.GetActiveDomains(ctx)
	if err != nil {
		slog.Error("list active domains failed", "err", err)
		return
	}
	if len(active) == 0 {
		return
	}

	serverIP := db.GetSMTPServerIP(ctx, defaultIP)
	hostname := db.GetSMTPHostname(ctx, defaultHostname)
	slog.Info("rechecking active domains", "count", len(active))

	runBounded(ctx, active, func(d model.Domain) {
		matched, _, status := store.CheckDomainMX(ctx, d.Domain, serverIP, hostname)
		_ = db.TouchDomainCheckTime(ctx, d.ID)
		if !matched {
			if err := db.DisableDomainMX(ctx, d.ID); err != nil {
				slog.Error("disable domain failed", "domain", d.Domain, "err", err)
			} else {
				slog.Warn("domain mx no longer valid, disabled", "domain", d.Domain, "status", status)
			}
		}
	})
}

func runBounded(ctx context.Context, items []model.Domain, fn func(model.Domain)) {
	sem := make(chan struct{}, mxWorkerConcurrency)
	var wg sync.WaitGroup
	for _, item := range items {
		if ctx.Err() != nil {
			break
		}
		d := item
		sem <- struct{}{}
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() { <-sem }()
			fn(d)
		}()
	}
	wg.Wait()
}
