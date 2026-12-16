package worker

import (
	"context"
	"log/slog"
	"time"

	"tempmail/internal/store"
)

// RunExpiryCleaner 定期清理过期临时邮箱与超时未验证的 pending 域名，随 ctx 优雅退出
func RunExpiryCleaner(ctx context.Context, db *store.Store) {
	ticker := time.NewTicker(1 * time.Minute)
	pendingCleanupTicker := time.NewTicker(1 * time.Hour)
	defer ticker.Stop()
	defer pendingCleanupTicker.Stop()

	slog.Info("mailbox expiry cleaner started", "interval", "1m")
	for {
		select {
		case <-ctx.Done():
			slog.Info("mailbox expiry cleaner stopped")
			return
		case <-ticker.C:
			opCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
			deleted, err := db.DeleteExpiredMailboxes(opCtx)
			cancel()
			if err != nil {
				slog.Error("expiry cleaner failed", "err", err)
			} else if deleted > 0 {
				slog.Info("expired mailboxes deleted", "count", deleted)
			}
		case <-pendingCleanupTicker.C:
			opCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
			expired, err := db.ExpireStalePendingDomains(opCtx, 72*time.Hour)
			cancel()
			if err != nil {
				slog.Error("stale pending domain cleanup failed", "err", err)
			} else if expired > 0 {
				slog.Info("stale pending domains disabled", "count", expired)
			}
		}
	}
}
