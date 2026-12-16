package store

import (
	"context"

	"tempmail/internal/model"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Store) InsertEmail(ctx context.Context, mailboxID uuid.UUID, sender, subject, bodyText, bodyHTML, raw string) (*model.Email, error) {
	safeSender := TruncateRunes(sender, 320)
	safeSubject := TruncateRunes(subject, 998)
	safeText := TruncateRunes(bodyText, 5*1024*1024)
	safeHTML := TruncateRunes(bodyHTML, 5*1024*1024)
	safeRaw := TruncateRunes(raw, 10*1024*1024)
	code := TruncateRunes(ExtractVerificationCode(safeSubject, safeText, safeHTML), 16)

	var e model.Email
	err := s.pool.QueryRow(ctx,
		`INSERT INTO emails (mailbox_id, sender, subject, body_text, body_html, raw_message, verification_code, size_bytes)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		 RETURNING id, mailbox_id, sender, subject, body_text, body_html, raw_message, verification_code, size_bytes, received_at`,
		mailboxID, safeSender, safeSubject, safeText, safeHTML, safeRaw, code, len(safeRaw),
	).Scan(&e.ID, &e.MailboxID, &e.Sender, &e.Subject, &e.BodyText, &e.BodyHTML, &e.RawMessage, &e.VerificationCode, &e.SizeBytes, &e.ReceivedAt)
	if err != nil {
		return nil, err
	}

	// 递增邮箱与全局累计收件计数（即使后续删除邮件也保留统计）
	_, _ = s.pool.Exec(ctx, `UPDATE mailboxes SET received_email_count = received_email_count + 1 WHERE id = $1`, mailboxID)
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO app_settings (key, value, updated_at)
		VALUES ('total_emails_received', '1', NOW())
		ON CONFLICT (key) DO UPDATE
		  SET value = (COALESCE(NULLIF(app_settings.value, ''), '0')::BIGINT + 1)::TEXT,
		      updated_at = NOW()
	`)

	return &e, nil
}

func (s *Store) ListEmails(ctx context.Context, mailboxID uuid.UUID, page, size int, query string) ([]model.EmailSummary, int, error) {
	escapedQuery := EscapeLikePattern(query)
	var total int
	err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM emails
		WHERE mailbox_id = $1
		  AND ($2 = '' OR sender ILIKE '%' || $2 || '%' ESCAPE '\' OR subject ILIKE '%' || $2 || '%' ESCAPE '\')
	`, mailboxID, escapedQuery).Scan(&total)
	if err != nil {
		return nil, 0, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT id, sender, subject, verification_code, size_bytes, received_at
		FROM emails
		WHERE mailbox_id = $1
		  AND ($2 = '' OR sender ILIKE '%' || $2 || '%' ESCAPE '\' OR subject ILIKE '%' || $2 || '%' ESCAPE '\')
		ORDER BY received_at DESC LIMIT $3 OFFSET $4
	`, mailboxID, escapedQuery, size, (page-1)*size)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	emails, err := pgx.CollectRows(rows, pgx.RowToStructByPos[model.EmailSummary])
	if err != nil {
		return nil, 0, err
	}
	if emails == nil {
		emails = []model.EmailSummary{}
	}
	return emails, total, nil
}

func (s *Store) GetEmail(ctx context.Context, emailID uuid.UUID, mailboxID uuid.UUID) (*model.Email, error) {
	var e model.Email
	err := s.pool.QueryRow(ctx,
		`SELECT id, mailbox_id, sender, subject, body_text, body_html, raw_message, verification_code, size_bytes, received_at
		 FROM emails WHERE id = $1 AND mailbox_id = $2`,
		emailID, mailboxID,
	).Scan(&e.ID, &e.MailboxID, &e.Sender, &e.Subject, &e.BodyText, &e.BodyHTML, &e.RawMessage, &e.VerificationCode, &e.SizeBytes, &e.ReceivedAt)
	if err != nil {
		return nil, err
	}

	// 递增邮箱与全局累计收件计数（即使后续删除邮件也保留统计）
	_, _ = s.pool.Exec(ctx, `UPDATE mailboxes SET received_email_count = received_email_count + 1 WHERE id = $1`, mailboxID)
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO app_settings (key, value, updated_at)
		VALUES ('total_emails_received', '1', NOW())
		ON CONFLICT (key) DO UPDATE
		  SET value = (COALESCE(NULLIF(app_settings.value, ''), '0')::BIGINT + 1)::TEXT,
		      updated_at = NOW()
	`)

	return &e, nil
}

func (s *Store) DeleteEmail(ctx context.Context, emailID uuid.UUID, mailboxID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM emails WHERE id = $1 AND mailbox_id = $2`, emailID, mailboxID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}
