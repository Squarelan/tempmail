package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"tempmail/internal/config"
	"tempmail/internal/realtime"
	"tempmail/internal/store"
	httptransport "tempmail/internal/transport/http"
	"tempmail/internal/worker"

	"github.com/redis/go-redis/v9"
)

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	cfg, err := config.Load()
	if err != nil {
		slog.Error("invalid configuration", "err", err)
		os.Exit(1)
	}

	rootCtx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	db, err := store.New(rootCtx, cfg.DBDSN)
	if err != nil {
		slog.Error("failed to connect database", "err", err)
		os.Exit(1)
	}
	defer db.Close()
	slog.Info("database connected")

	if err := db.EnsureSchema(rootCtx); err != nil {
		slog.Error("schema ensure failed", "err", err)
		os.Exit(1)
	}
	slog.Info("database schema verified")

	rdb := redis.NewClient(&redis.Options{
		Addr:         cfg.RedisAddr,
		Password:     cfg.RedisPassword,
		DB:           0,
		PoolSize:     0,
		MinIdleConns: 10,
		DialTimeout:  3 * time.Second,
		ReadTimeout:  2 * time.Second,
		WriteTimeout: 2 * time.Second,
	})
	if err := rdb.Ping(rootCtx).Err(); err != nil {
		slog.Error("failed to connect redis", "err", err)
		os.Exit(1)
	}
	defer rdb.Close()
	slog.Info("redis connected")

	writeAdminKeyFileIfMissing(rootCtx, db, cfg.AdminKeyFile)

	hub := realtime.NewHub(rdb)

	var workerWG sync.WaitGroup
	workerWG.Add(3)
	go func() {
		defer workerWG.Done()
		hub.Run(rootCtx)
	}()
	go func() {
		defer workerWG.Done()
		worker.RunExpiryCleaner(rootCtx, db)
	}()
	go func() {
		defer workerWG.Done()
		worker.RunMXVerifier(rootCtx, db, cfg.SMTPServerIP, cfg.SMTPHostname)
	}()

	router := httptransport.NewRouter(cfg, db, rdb, hub)
	// WriteTimeout 置为 0 以支持 SSE 长连接（普通接口通过 Nginx proxy_read_timeout 和 context 管控）
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      0,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		slog.Info("api server listening", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("http server error", "err", err)
			stop()
		}
	}()

	<-rootCtx.Done()
	slog.Info("shutting down api server...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		slog.Error("http server forced shutdown", "err", err)
	}
	workerWG.Wait()
	slog.Info("api server exited cleanly")
}

func writeAdminKeyFileIfMissing(ctx context.Context, db *store.Store, keyFile string) {
	if keyFile == "" {
		return
	}
	if _, err := os.Stat(keyFile); err == nil {
		slog.Info("admin key file already exists, skipping rewrite", "path", keyFile)
		return
	}
	opCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	adminKey, err := db.GetAdminAPIKey(opCtx)
	if err != nil {
		slog.Warn("could not fetch initial admin key", "err", err)
		return
	}
	if err := os.MkdirAll(filepath.Dir(keyFile), 0700); err != nil {
		slog.Warn("could not create admin key directory", "path", keyFile, "err", err)
		return
	}
	content := "# TempMail Admin API Key\n# Auto-generated on first startup — keep this file secret!\n\nADMIN_API_KEY=" + adminKey + "\n"
	if err := os.WriteFile(keyFile, []byte(content), 0600); err != nil {
		slog.Warn("could not write admin key file", "path", keyFile, "err", err)
		return
	}
	slog.Info("initial admin key written safely (0600)", "path", keyFile)
}
