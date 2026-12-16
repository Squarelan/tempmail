package store

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"tempmail/internal/model"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const accountSelectCols = `id, username, email, api_key, github_id, linuxdo_id, is_admin, is_active, is_system, permanent_mailbox_quota, created_at, updated_at`

func scanAccount(row pgx.Row) (*model.Account, error) {
	var a model.Account
	err := row.Scan(
		&a.ID, &a.Username, &a.Email, &a.APIKey, &a.GitHubID, &a.LinuxDOID,
		&a.IsAdmin, &a.IsActive, &a.IsSystem, &a.PermanentMailboxQuota, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (s *Store) GetAccountByAPIKey(ctx context.Context, apiKey string) (*model.Account, error) {
	return scanAccount(s.pool.QueryRow(ctx,
		`SELECT `+accountSelectCols+` FROM accounts WHERE api_key = $1 AND is_active = TRUE`,
		apiKey,
	))
}

func (s *Store) CreateAccount(ctx context.Context, username, email string, isAdmin bool) (*model.Account, error) {
	apiKey := generateAPIKey()
	a, err := scanAccount(s.pool.QueryRow(ctx,
		`INSERT INTO accounts (username, email, api_key, is_admin) VALUES ($1, $2, $3, $4)
		 RETURNING `+accountSelectCols,
		username, TruncateRunes(strings.TrimSpace(email), 255), apiKey, isAdmin,
	))
	if err != nil {
		if IsUniqueViolation(err) {
			return nil, ErrUniqueViolation
		}
		return nil, err
	}
	return a, nil
}

var nonUsernameCharRe = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)

func sanitizeOAuthUsername(raw, fallbackPrefix string) string {
	clean := nonUsernameCharRe.ReplaceAllString(strings.TrimSpace(raw), "_")
	clean = strings.Trim(clean, "_-")
	if len(clean) < 2 {
		clean = fallbackPrefix + "_" + generateRandomToken(6)
	}
	if len(clean) > 52 {
		clean = clean[:52]
	}
	return clean
}

// FindOrCreateOAuthAccount 根据外部 OAuth 提供商 ID 查找或自动创建账户（支持 github / linuxdo）
func (s *Store) FindOrCreateOAuthAccount(ctx context.Context, provider, providerID, preferredUsername, email string) (*model.Account, error) {
	col := ""
	prefix := "user"
	switch provider {
	case "github":
		col = "github_id"
		prefix = "gh"
	case "linuxdo":
		col = "linuxdo_id"
		prefix = "ld"
	default:
		return nil, fmt.Errorf("unsupported oauth provider: %s", provider)
	}

	existing, err := scanAccount(s.pool.QueryRow(ctx,
		`SELECT `+accountSelectCols+` FROM accounts WHERE `+col+` = $1 AND is_active = TRUE`,
		providerID,
	))
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	baseName := sanitizeOAuthUsername(preferredUsername, prefix)
	cleanEmail := TruncateRunes(strings.TrimSpace(email), 255)
	for attempt := 0; attempt < 8; attempt++ {
		candidate := baseName
		if attempt > 0 {
			candidate = fmt.Sprintf("%s_%s", baseName, generateRandomToken(4))
		}
		apiKey := generateAPIKey()
		a, err := scanAccount(s.pool.QueryRow(ctx,
			`INSERT INTO accounts (username, email, api_key, `+col+`, is_admin)
			 VALUES ($1, $2, $3, $4, FALSE)
			 RETURNING `+accountSelectCols,
			candidate, cleanEmail, apiKey, providerID,
		))
		if err == nil {
			return a, nil
		}
		if IsUniqueViolation(err) {
			// 若是并发情况下 providerID 冲突，直接重新查出已有账号
			if raceExisting, rErr := scanAccount(s.pool.QueryRow(ctx,
				`SELECT `+accountSelectCols+` FROM accounts WHERE `+col+` = $1 AND is_active = TRUE`,
				providerID,
			)); rErr == nil {
				return raceExisting, nil
			}
			continue
		}
		return nil, err
	}
	return nil, ErrUniqueViolation
}

func (s *Store) DeleteAccount(ctx context.Context, accountID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM accounts WHERE id = $1`, accountID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) ListAccounts(ctx context.Context, page, size int, query, role string) ([]model.Account, int, error) {
	escapedQuery := EscapeLikePattern(query)
	var total int
	err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM accounts
		WHERE ($1 = '' OR username ILIKE '%' || $1 || '%' ESCAPE '\' OR email ILIKE '%' || $1 || '%' ESCAPE '\')
		  AND (
		    $2 = '' OR $2 = 'all' OR
		    ($2 = 'admin' AND is_admin = TRUE AND is_system = FALSE) OR
		    ($2 = 'user' AND is_admin = FALSE AND is_system = FALSE) OR
		    ($2 = 'system' AND is_system = TRUE)
		  )
	`, escapedQuery, role).Scan(&total)
	if err != nil {
		return nil, 0, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT `+accountSelectCols+`
		FROM accounts
		WHERE ($1 = '' OR username ILIKE '%' || $1 || '%' ESCAPE '\' OR email ILIKE '%' || $1 || '%' ESCAPE '\')
		  AND (
		    $2 = '' OR $2 = 'all' OR
		    ($2 = 'admin' AND is_admin = TRUE AND is_system = FALSE) OR
		    ($2 = 'user' AND is_admin = FALSE AND is_system = FALSE) OR
		    ($2 = 'system' AND is_system = TRUE)
		  )
		ORDER BY created_at DESC LIMIT $3 OFFSET $4
	`, escapedQuery, role, size, (page-1)*size)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	accounts := make([]model.Account, 0)
	for rows.Next() {
		a, err := scanAccount(rows)
		if err != nil {
			return nil, 0, err
		}
		accounts = append(accounts, *a)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return accounts, total, nil
}

func (s *Store) GetAccountByID(ctx context.Context, accountID uuid.UUID) (*model.Account, error) {
	return scanAccount(s.pool.QueryRow(ctx, `SELECT `+accountSelectCols+` FROM accounts WHERE id = $1`, accountID))
}

func (s *Store) GetAccountByUsername(ctx context.Context, username string) (*model.Account, error) {
	return scanAccount(s.pool.QueryRow(ctx, `SELECT `+accountSelectCols+` FROM accounts WHERE username = $1`, username))
}

func (s *Store) GetPrimaryActiveAdmin(ctx context.Context) (*model.Account, error) {
	return scanAccount(s.pool.QueryRow(ctx,
		`SELECT `+accountSelectCols+` FROM accounts
		 WHERE is_admin = TRUE AND is_active = TRUE AND is_system = FALSE
		 ORDER BY created_at LIMIT 1`,
	))
}

func (s *Store) CountActiveAdmins(ctx context.Context) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM accounts WHERE is_admin = TRUE AND is_active = TRUE AND is_system = FALSE`,
	).Scan(&total)
	return total, err
}

func (s *Store) SetAccountAdmin(ctx context.Context, accountID uuid.UUID, isAdmin bool) (*model.Account, error) {
	return scanAccount(s.pool.QueryRow(ctx,
		`UPDATE accounts SET is_admin = $2, updated_at = NOW() WHERE id = $1 RETURNING `+accountSelectCols,
		accountID, isAdmin,
	))
}

func (s *Store) SetAccountPermanentQuota(ctx context.Context, accountID uuid.UUID, quota int) (*model.Account, error) {
	return scanAccount(s.pool.QueryRow(ctx,
		`UPDATE accounts SET permanent_mailbox_quota = $2, updated_at = NOW() WHERE id = $1 RETURNING `+accountSelectCols,
		accountID, quota,
	))
}

func (s *Store) CountPermanentMailboxesByAccount(ctx context.Context, accountID uuid.UUID) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM mailboxes WHERE account_id = $1 AND is_permanent = TRUE AND is_catchall = FALSE`,
		accountID,
	).Scan(&total)
	return total, err
}

func (s *Store) CountActiveMailboxesByAccount(ctx context.Context, accountID uuid.UUID) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM mailboxes
		 WHERE account_id = $1 AND is_catchall = FALSE
		   AND (is_permanent = TRUE OR expires_at IS NULL OR expires_at > NOW())`,
		accountID,
	).Scan(&total)
	return total, err
}

func (s *Store) GetAdminAPIKey(ctx context.Context) (string, error) {
	var apiKey string
	err := s.pool.QueryRow(ctx,
		`SELECT api_key FROM accounts WHERE is_admin = TRUE AND is_active = TRUE ORDER BY created_at LIMIT 1`,
	).Scan(&apiKey)
	return apiKey, err
}
