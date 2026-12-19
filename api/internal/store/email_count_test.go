package store

import (
	"context"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestDeliveryCountsOnlyCommittedInserts(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL TEST_DATABASE_URL")
	}
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["search_path"] = "pg_temp"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	_, err = pool.Exec(ctx, `
 CREATE TEMP TABLE mailboxes(id uuid PRIMARY KEY, received_email_count int DEFAULT 0);
 CREATE TEMP TABLE emails(id uuid DEFAULT gen_random_uuid(), mailbox_id uuid REFERENCES mailboxes(id), sender text,subject text,body_text text,body_html text,raw_message text,verification_code text,size_bytes int,received_at timestamptz DEFAULT now());
 CREATE TEMP TABLE app_settings(key text PRIMARY KEY,value text CHECK(value <> '2'),updated_at timestamptz);`)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if _, err = pool.Exec(ctx, "INSERT INTO mailboxes(id) VALUES ($1)", id); err != nil {
		t.Fatal(err)
	}
	s := Store{pool: pool}
	send := func() (uuid.UUID, error) {
		e, err := s.InsertEmail(ctx, id, "sender", "test", "text", "", "raw")
		if err != nil {
			return uuid.Nil, err
		}
		return e.ID, nil
	}
	check := func(expected int) {
		t.Helper()
		var m, g, c int
		err := pool.QueryRow(ctx, "SELECT received_email_count,(SELECT value::int FROM app_settings WHERE key='total_emails_received'),(SELECT count(*) FROM emails) FROM mailboxes WHERE id=$1", id).Scan(&m, &g, &c)
		if err != nil || m != 1 || g != 1 || c != expected {
			t.Fatalf("mailbox=%d global=%d rows=%d err=%v", m, g, c, err)
		}
	}
	mid, err := send()
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 3; i++ {
		if _, err = s.GetEmail(ctx, mid, id); err != nil {
			t.Fatal(err)
		}
	}
	check(1)
	// 第二次投递触发模拟的全局计数写入失败。
	if _, err = send(); err == nil {
		t.Fatal("expected rollback")
	}
	check(1)
	if err = s.DeleteEmail(ctx, mid, id); err != nil {
		t.Fatal(err)
	}
	check(0)
}
