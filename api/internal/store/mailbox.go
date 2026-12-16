package store

import (
	"context"
	"strings"
	"time"

	"tempmail/internal/model"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func mailboxExpiresAt(ttlMinutes int) *time.Time {
	if ttlMinutes <= 0 {
		ttlMinutes = 30
	}
	expiresAt := time.Now().Add(time.Duration(ttlMinutes) * time.Minute)
	return &expiresAt
}

// CreateMailboxAtomic 在事务内锁定账号行，原子校验总邮箱上限与永久邮箱额度后创建邮箱
func (s *Store) CreateMailboxAtomic(
	ctx context.Context,
	accountID uuid.UUID,
	isAdmin bool,
	maxMailboxes int,
	address string,
	domainID int,
	fullAddress string,
	ttlMinutes int,
	isPermanent bool,
) (*model.Mailbox, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var permanentQuota int
	if err := tx.QueryRow(ctx, `SELECT permanent_mailbox_quota FROM accounts WHERE id = $1 FOR UPDATE`, accountID).Scan(&permanentQuota); err != nil {
		return nil, err
	}

	if !isAdmin {
		if maxMailboxes > 0 {
			var activeCount int
			if err := tx.QueryRow(ctx,
				`SELECT COUNT(*) FROM mailboxes
				 WHERE account_id = $1 AND is_catchall = FALSE
				   AND (is_permanent = TRUE OR expires_at IS NULL OR expires_at > NOW())`,
				accountID,
			).Scan(&activeCount); err != nil {
				return nil, err
			}
			if activeCount >= maxMailboxes {
				return nil, ErrMaxMailboxesReached
			}
		}

		if isPermanent {
			var permanentCount int
			if err := tx.QueryRow(ctx,
				`SELECT COUNT(*) FROM mailboxes WHERE account_id = $1 AND is_permanent = TRUE AND is_catchall = FALSE`,
				accountID,
			).Scan(&permanentCount); err != nil {
				return nil, err
			}
			if permanentCount >= permanentQuota {
				return nil, ErrPermanentQuotaReached
			}
		}
	}

	var expiresAt *time.Time
	if !isPermanent {
		expiresAt = mailboxExpiresAt(ttlMinutes)
	}

	var m model.Mailbox
	err = tx.QueryRow(ctx,
		`INSERT INTO mailboxes (account_id, address, domain_id, full_address, expires_at, is_catchall, is_permanent)
		 VALUES ($1, $2, $3, $4, $5, FALSE, $6)
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at`,
		accountID, address, domainID, fullAddress, expiresAt, isPermanent,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		if IsUniqueViolation(err) {
			return nil, ErrUniqueViolation
		}
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &m, nil
}

// ClaimCatchallMailboxAtomic 在事务内校验上限与永久配额后原子认领 Catch-all 邮箱
func (s *Store) ClaimCatchallMailboxAtomic(
	ctx context.Context,
	mailboxID uuid.UUID,
	accountID uuid.UUID,
	isAdmin bool,
	maxMailboxes int,
	ttlMinutes int,
	isPermanent bool,
) (*model.Mailbox, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var permanentQuota int
	if err := tx.QueryRow(ctx, `SELECT permanent_mailbox_quota FROM accounts WHERE id = $1 FOR UPDATE`, accountID).Scan(&permanentQuota); err != nil {
		return nil, err
	}

	if !isAdmin {
		if maxMailboxes > 0 {
			var activeCount int
			if err := tx.QueryRow(ctx,
				`SELECT COUNT(*) FROM mailboxes
				 WHERE account_id = $1 AND is_catchall = FALSE
				   AND (is_permanent = TRUE OR expires_at IS NULL OR expires_at > NOW())`,
				accountID,
			).Scan(&activeCount); err != nil {
				return nil, err
			}
			if activeCount >= maxMailboxes {
				return nil, ErrMaxMailboxesReached
			}
		}

		if isPermanent {
			var permanentCount int
			if err := tx.QueryRow(ctx,
				`SELECT COUNT(*) FROM mailboxes WHERE account_id = $1 AND is_permanent = TRUE AND is_catchall = FALSE`,
				accountID,
			).Scan(&permanentCount); err != nil {
				return nil, err
			}
			if permanentCount >= permanentQuota {
				return nil, ErrPermanentQuotaReached
			}
		}
	}

	var expiresAt *time.Time
	if !isPermanent {
		expiresAt = mailboxExpiresAt(ttlMinutes)
	}

	var m model.Mailbox
	err = tx.QueryRow(ctx,
		`UPDATE mailboxes
		 SET account_id = $2,
		     is_catchall = FALSE,
		     is_permanent = $4,
		     expires_at = CASE
		       WHEN $4 THEN NULL
		       ELSE COALESCE(GREATEST(expires_at, $3), $3)
		     END
		 WHERE id = $1 AND is_catchall = TRUE
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at`,
		mailboxID, accountID, expiresAt, isPermanent,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &m, nil
}

// UpgradeMailboxPermanentAtomic 事务内校验永久邮箱额度并升级既有邮箱为永久邮箱
func (s *Store) UpgradeMailboxPermanentAtomic(
	ctx context.Context,
	mailboxID uuid.UUID,
	accountID uuid.UUID,
	isAdmin bool,
) (*model.Mailbox, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var permanentQuota int
	if err := tx.QueryRow(ctx, `SELECT permanent_mailbox_quota FROM accounts WHERE id = $1 FOR UPDATE`, accountID).Scan(&permanentQuota); err != nil {
		return nil, err
	}

	if !isAdmin {
		var permanentCount int
		if err := tx.QueryRow(ctx,
			`SELECT COUNT(*) FROM mailboxes WHERE account_id = $1 AND is_permanent = TRUE AND is_catchall = FALSE`,
			accountID,
		).Scan(&permanentCount); err != nil {
			return nil, err
		}
		if permanentCount >= permanentQuota {
			return nil, ErrPermanentQuotaReached
		}
	}

	var m model.Mailbox
	err = tx.QueryRow(ctx,
		`UPDATE mailboxes
		 SET is_permanent = TRUE, expires_at = NULL
		 WHERE id = $1 AND account_id = $2 AND is_catchall = FALSE
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at`,
		mailboxID, accountID,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) ListMailboxes(ctx context.Context, accountID uuid.UUID, page, size int, query, kind string) ([]model.Mailbox, int, error) {
	escapedQuery := EscapeLikePattern(query)
	var total int
	err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM mailboxes
		WHERE account_id = $1
		  AND ($2 = '' OR full_address ILIKE '%' || $2 || '%' ESCAPE '\')
		  AND (
		    $3 = '' OR $3 = 'all' OR
		    ($3 = 'permanent' AND is_permanent = TRUE) OR
		    ($3 = 'temporary' AND is_permanent = FALSE) OR
		    ($3 = 'catchall' AND is_catchall = TRUE)
		  )
	`, accountID, escapedQuery, kind).Scan(&total)
	if err != nil {
		return nil, 0, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT
			mb.id,
			mb.account_id,
			mb.address,
			mb.domain_id,
			mb.full_address,
			mb.is_catchall,
			mb.is_permanent,
			COUNT(e.id)::INT AS email_count,
			mb.received_email_count,
			mb.created_at,
			mb.expires_at
		FROM mailboxes mb
		LEFT JOIN emails e ON e.mailbox_id = mb.id
		WHERE mb.account_id = $1
		  AND ($2 = '' OR mb.full_address ILIKE '%' || $2 || '%' ESCAPE '\')
		  AND (
		    $3 = '' OR $3 = 'all' OR
		    ($3 = 'permanent' AND mb.is_permanent = TRUE) OR
		    ($3 = 'temporary' AND mb.is_permanent = FALSE) OR
		    ($3 = 'catchall' AND mb.is_catchall = TRUE)
		  )
		GROUP BY mb.id
		ORDER BY mb.is_permanent DESC, mb.created_at DESC
		LIMIT $4 OFFSET $5
	`, accountID, escapedQuery, kind, size, (page-1)*size)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	mailboxes := make([]model.Mailbox, 0)
	for rows.Next() {
		var m model.Mailbox
		if err := rows.Scan(
			&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress,
			&m.IsCatchall, &m.IsPermanent, &m.EmailCount, &m.ReceivedEmailCount, &m.CreatedAt, &m.ExpiresAt,
		); err != nil {
			return nil, 0, err
		}
		mailboxes = append(mailboxes, m)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return mailboxes, total, nil
}

func (s *Store) GetMailbox(ctx context.Context, mailboxID uuid.UUID, accountID uuid.UUID) (*model.Mailbox, error) {
	var m model.Mailbox
	err := s.pool.QueryRow(ctx,
		`SELECT id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at
		 FROM mailboxes WHERE id = $1 AND account_id = $2`,
		mailboxID, accountID,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) GetMailboxByID(ctx context.Context, mailboxID uuid.UUID) (*model.Mailbox, error) {
	var m model.Mailbox
	err := s.pool.QueryRow(ctx,
		`SELECT id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at
		 FROM mailboxes WHERE id = $1`,
		mailboxID,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) DeleteMailbox(ctx context.Context, mailboxID uuid.UUID, accountID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM mailboxes WHERE id = $1 AND account_id = $2`, mailboxID, accountID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) DeleteCatchallMailbox(ctx context.Context, mailboxID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM mailboxes WHERE id = $1 AND is_catchall = TRUE`, mailboxID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) GetMailboxByFullAddress(ctx context.Context, fullAddress string) (*model.Mailbox, error) {
	var m model.Mailbox
	err := s.pool.QueryRow(ctx,
		`SELECT id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at
		 FROM mailboxes WHERE full_address = $1`,
		strings.ToLower(fullAddress),
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) CountCatchallMailboxesByAccount(ctx context.Context, accountID uuid.UUID) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM mailboxes WHERE account_id = $1 AND is_catchall = TRUE`,
		accountID,
	).Scan(&total)
	return total, err
}

func (s *Store) ListCatchallMailboxes(ctx context.Context, page, size int, query, owner string) ([]model.CatchallMailboxSummary, int, error) {
	escapedQuery := EscapeLikePattern(query)
	var total int
	err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM mailboxes mb
		JOIN accounts a ON a.id = mb.account_id
		WHERE mb.is_catchall = TRUE
		  AND ($1 = '' OR mb.full_address ILIKE '%' || $1 || '%' ESCAPE '\' OR a.username ILIKE '%' || $1 || '%' ESCAPE '\')
		  AND (
		    $2 = '' OR $2 = 'all' OR
		    ($2 = 'admin' AND a.is_admin = TRUE AND a.is_system = FALSE) OR
		    ($2 = 'user' AND a.is_admin = FALSE AND a.is_system = FALSE) OR
		    ($2 = 'system' AND a.is_system = TRUE)
		  )
	`, escapedQuery, owner).Scan(&total)
	if err != nil {
		return nil, 0, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT
			mb.id,
			mb.account_id,
			a.username,
			a.is_admin,
			a.is_system,
			mb.address,
			mb.domain_id,
			mb.full_address,
			mb.is_catchall,
			COUNT(e.id)::INT AS email_count,
			MAX(e.received_at) AS last_received_at,
			mb.created_at,
			mb.expires_at
		FROM mailboxes mb
		JOIN accounts a ON a.id = mb.account_id
		LEFT JOIN emails e ON e.mailbox_id = mb.id
		WHERE mb.is_catchall = TRUE
		  AND ($1 = '' OR mb.full_address ILIKE '%' || $1 || '%' ESCAPE '\' OR a.username ILIKE '%' || $1 || '%' ESCAPE '\')
		  AND (
		    $2 = '' OR $2 = 'all' OR
		    ($2 = 'admin' AND a.is_admin = TRUE AND a.is_system = FALSE) OR
		    ($2 = 'user' AND a.is_admin = FALSE AND a.is_system = FALSE) OR
		    ($2 = 'system' AND a.is_system = TRUE)
		  )
		GROUP BY mb.id, a.username, a.is_admin, a.is_system
		ORDER BY MAX(e.received_at) DESC NULLS LAST, mb.created_at DESC
		LIMIT $3 OFFSET $4
	`, escapedQuery, owner, size, (page-1)*size)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	result := make([]model.CatchallMailboxSummary, 0)
	for rows.Next() {
		var item model.CatchallMailboxSummary
		if err := rows.Scan(
			&item.ID, &item.AccountID, &item.OwnerUsername, &item.OwnerIsAdmin, &item.OwnerIsSystem,
			&item.Address, &item.DomainID, &item.FullAddress, &item.IsCatchall,
			&item.EmailCount, &item.LastReceivedAt, &item.CreatedAt, &item.ExpiresAt,
		); err != nil {
			return nil, 0, err
		}
		result = append(result, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return result, total, nil
}

func (s *Store) UpsertCatchallMailbox(ctx context.Context, accountID uuid.UUID, address string, domainID int, fullAddress string, ttlMinutes int) (*model.Mailbox, error) {
	expiresAt := mailboxExpiresAt(ttlMinutes)
	var m model.Mailbox
	err := s.pool.QueryRow(ctx,
		`INSERT INTO mailboxes (account_id, address, domain_id, full_address, expires_at, is_catchall, is_permanent)
		 VALUES ($1, $2, $3, $4, $5, TRUE, FALSE)
		 ON CONFLICT (full_address) DO UPDATE
		   SET expires_at = CASE
		     WHEN mailboxes.is_permanent THEN NULL
		     ELSE COALESCE(GREATEST(mailboxes.expires_at, EXCLUDED.expires_at), EXCLUDED.expires_at)
		   END
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at`,
		accountID, address, domainID, fullAddress, expiresAt,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) RefreshCatchallMailbox(ctx context.Context, mailboxID uuid.UUID, ttlMinutes int) (*model.Mailbox, error) {
	expiresAt := mailboxExpiresAt(ttlMinutes)
	var m model.Mailbox
	err := s.pool.QueryRow(ctx,
		`UPDATE mailboxes
		 SET expires_at = COALESCE(GREATEST(expires_at, $2), $2)
		 WHERE id = $1 AND is_catchall = TRUE
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at`,
		mailboxID, expiresAt,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) ReassignCatchallMailbox(ctx context.Context, mailboxID uuid.UUID, accountID uuid.UUID, ttlMinutes int) (*model.Mailbox, error) {
	expiresAt := mailboxExpiresAt(ttlMinutes)
	var m model.Mailbox
	err := s.pool.QueryRow(ctx,
		`UPDATE mailboxes
		 SET account_id = $2,
		     is_catchall = TRUE,
		     is_permanent = FALSE,
		     expires_at = COALESCE(GREATEST(expires_at, $3), $3)
		 WHERE id = $1 AND is_catchall = TRUE
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, created_at, expires_at`,
		mailboxID, accountID, expiresAt,
	).Scan(&m.ID, &m.AccountID, &m.Address, &m.DomainID, &m.FullAddress, &m.IsCatchall, &m.IsPermanent, &m.CreatedAt, &m.ExpiresAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Store) DeleteExpiredMailboxes(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(ctx,
		`DELETE FROM mailboxes WHERE is_permanent = FALSE AND expires_at IS NOT NULL AND expires_at < NOW()`,
	)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// RenewMailbox 为临时邮箱延长有效期（受单个邮箱最长存活上限约束）
func (s *Store) RenewMailbox(ctx context.Context, mailboxID, accountID uuid.UUID, renewMinutes, maxTTLMinutes int) (*model.Mailbox, bool, error) {
	if renewMinutes <= 0 {
		renewMinutes = 30
	}
	if maxTTLMinutes <= 0 {
		maxTTLMinutes = 1440
	}

	mb, err := s.GetMailbox(ctx, mailboxID, accountID)
	if err != nil {
		return nil, false, err
	}
	if mb.IsPermanent {
		return mb, false, nil
	}

	now := time.Now()
	base := now
	if mb.ExpiresAt != nil && mb.ExpiresAt.After(now) {
		base = *mb.ExpiresAt
	}
	target := base.Add(time.Duration(renewMinutes) * time.Minute)
	capTime := mb.CreatedAt.Add(time.Duration(maxTTLMinutes) * time.Minute)
	capped := false
	if target.After(capTime) {
		target = capTime
		capped = true
	}

	var updated model.Mailbox
	err = s.pool.QueryRow(ctx,
		`UPDATE mailboxes
		 SET expires_at = $3
		 WHERE id = $1 AND account_id = $2 AND is_permanent = FALSE
		 RETURNING id, account_id, address, domain_id, full_address, is_catchall, is_permanent, received_email_count, created_at, expires_at`,
		mailboxID, accountID, target,
	).Scan(
		&updated.ID, &updated.AccountID, &updated.Address, &updated.DomainID, &updated.FullAddress,
		&updated.IsCatchall, &updated.IsPermanent, &updated.ReceivedEmailCount, &updated.CreatedAt, &updated.ExpiresAt,
	)
	if err != nil {
		return nil, false, err
	}
	return &updated, capped, nil
}

func (s *Store) ResolveUnknownRecipientOwner(ctx context.Context, policy string) (*model.Account, error) {
	if NormalizeUnknownRecipientPolicy(policy) == UnknownRecipientPolicyAdminOnly {
		if configured, err := s.GetConfiguredCatchallAdmin(ctx); err == nil {
			return configured, nil
		}
		return s.GetPrimaryActiveAdmin(ctx)
	}
	return s.GetAccountByUsername(ctx, CatchallSystemUsername)
}

func (s *Store) GetConfiguredCatchallAdmin(ctx context.Context) (*model.Account, error) {
	value, err := s.GetSetting(ctx, "catchall_admin_account_id")
	if err != nil {
		return nil, err
	}
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, pgx.ErrNoRows
	}
	accountID, err := uuid.Parse(value)
	if err != nil {
		return nil, err
	}
	account, err := s.GetAccountByID(ctx, accountID)
	if err != nil {
		return nil, err
	}
	if !account.IsAdmin || !account.IsActive || account.IsSystem {
		return nil, pgx.ErrNoRows
	}
	return account, nil
}
