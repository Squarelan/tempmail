package store

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
	"time"

	"tempmail/internal/model"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	mxLookupTimeout  = 5 * time.Second
	domainSelectCols = `id, domain, is_active, status, disabled_by_admin, admin_only, submitted_by, supports_single, supports_wildcard, created_at, mx_checked_at`
)

func scanDomain(row pgx.Row) (*model.Domain, error) {
	var d model.Domain
	err := row.Scan(
		&d.ID, &d.Domain, &d.IsActive, &d.Status, &d.DisabledByAdmin, &d.AdminOnly,
		&d.SubmittedBy, &d.SupportsSingle, &d.SupportsWildcard, &d.CreatedAt, &d.MxCheckedAt,
	)
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *Store) AddDomain(ctx context.Context, domain string, submittedBy *uuid.UUID) (*model.Domain, error) {
	normalized, err := NormalizeManagedDomain(domain)
	if err != nil {
		return nil, err
	}
	isWildcard := IsWildcardDomain(normalized)
	d, err := scanDomain(s.pool.QueryRow(ctx,
		`INSERT INTO domains (domain, is_active, status, disabled_by_admin, submitted_by, supports_single, supports_wildcard)
		 VALUES ($1, TRUE, 'active', FALSE, $2, $3, $4)
		 RETURNING `+domainSelectCols,
		normalized, submittedBy, !isWildcard, isWildcard,
	))
	if err != nil {
		if IsUniqueViolation(err) {
			return nil, ErrUniqueViolation
		}
		return nil, err
	}
	return d, nil
}

func (s *Store) AddDomainPending(ctx context.Context, domain string, submittedBy *uuid.UUID, byAdmin bool) (*model.Domain, error) {
	normalized, err := NormalizeManagedDomain(domain)
	if err != nil {
		return nil, err
	}

	existing, err := s.GetDomainByNameAnyStatus(ctx, normalized)
	if err == nil {
		if existing.Status == "disabled" && existing.DisabledByAdmin && !byAdmin {
			return nil, ErrDomainDisabledByAdmin
		}
		if existing.Status == "active" {
			return existing, nil
		}
		return scanDomain(s.pool.QueryRow(ctx,
			`UPDATE domains
			 SET status = 'pending', is_active = FALSE, disabled_by_admin = FALSE
			 WHERE id = $1
			 RETURNING `+domainSelectCols,
			existing.ID,
		))
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	d, err := scanDomain(s.pool.QueryRow(ctx,
		`INSERT INTO domains (domain, is_active, status, disabled_by_admin, submitted_by)
		 VALUES ($1, FALSE, 'pending', FALSE, $2)
		 RETURNING `+domainSelectCols,
		normalized, submittedBy,
	))
	if err != nil {
		if IsUniqueViolation(err) {
			return s.GetDomainByNameAnyStatus(ctx, normalized)
		}
		return nil, err
	}
	return d, nil
}

func (s *Store) ListDomains(ctx context.Context) ([]model.Domain, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+domainSelectCols+` FROM domains ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Domain, 0)
	for rows.Next() {
		d, err := scanDomain(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (s *Store) ListPublicDomains(ctx context.Context) ([]model.Domain, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+domainSelectCols+` FROM domains WHERE admin_only = FALSE ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Domain, 0)
	for rows.Next() {
		d, err := scanDomain(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (s *Store) GetActiveDomains(ctx context.Context) ([]model.Domain, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+domainSelectCols+` FROM domains WHERE is_active = TRUE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Domain, 0)
	for rows.Next() {
		d, err := scanDomain(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (s *Store) GetRandomActiveDomain(ctx context.Context, allowAdminOnly bool) (*model.Domain, error) {
	if allowAdminOnly {
		return scanDomain(s.pool.QueryRow(ctx,
			`SELECT `+domainSelectCols+` FROM domains
			 WHERE is_active = TRUE AND LEFT(domain, 2) <> '*.' ORDER BY RANDOM() LIMIT 1`,
		))
	}
	return scanDomain(s.pool.QueryRow(ctx,
		`SELECT `+domainSelectCols+` FROM domains
		 WHERE is_active = TRUE AND admin_only = FALSE AND LEFT(domain, 2) <> '*.' ORDER BY RANDOM() LIMIT 1`,
	))
}

func (s *Store) GetDomainByName(ctx context.Context, domain string) (*model.Domain, error) {
	normalized, err := NormalizeManagedDomain(domain)
	if err != nil {
		return nil, err
	}
	return scanDomain(s.pool.QueryRow(ctx,
		`SELECT `+domainSelectCols+` FROM domains WHERE domain = $1 AND is_active = TRUE`,
		normalized,
	))
}

func (s *Store) GetDomainByNameAnyStatus(ctx context.Context, domain string) (*model.Domain, error) {
	normalized, err := NormalizeManagedDomain(domain)
	if err != nil {
		return nil, err
	}
	return scanDomain(s.pool.QueryRow(ctx,
		`SELECT `+domainSelectCols+` FROM domains WHERE domain = $1`,
		normalized,
	))
}

func (s *Store) ResolveActiveDomain(ctx context.Context, domain string) (*model.Domain, error) {
	normalized, err := NormalizeManagedDomain(domain)
	if err != nil {
		return nil, err
	}

	exactDomain, err := s.GetDomainByName(ctx, normalized)
	if err == nil {
		return exactDomain, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	rows, err := s.pool.Query(ctx,
		`SELECT `+domainSelectCols+`
		 FROM domains
		 WHERE is_active = TRUE AND domain LIKE '*.%'
		 ORDER BY LENGTH(domain) DESC, created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		d, err := scanDomain(rows)
		if err != nil {
			return nil, err
		}
		if DomainMatchesRule(d.Domain, normalized) {
			return d, nil
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return nil, pgx.ErrNoRows
}

func (s *Store) GetDomainByID(ctx context.Context, domainID int) (*model.Domain, error) {
	return scanDomain(s.pool.QueryRow(ctx, `SELECT `+domainSelectCols+` FROM domains WHERE id = $1`, domainID))
}

func (s *Store) ListPendingDomains(ctx context.Context) ([]model.Domain, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+domainSelectCols+` FROM domains WHERE status = 'pending' ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]model.Domain, 0)
	for rows.Next() {
		d, err := scanDomain(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (s *Store) CountPendingDomains(ctx context.Context) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM domains WHERE status = 'pending'`).Scan(&total)
	return total, err
}

func (s *Store) CountPendingDomainsByAccount(ctx context.Context, accountID uuid.UUID) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM domains WHERE status = 'pending' AND submitted_by = $1`, accountID).Scan(&total)
	return total, err
}

func (s *Store) ExpireStalePendingDomains(ctx context.Context, maxAge time.Duration) (int64, error) {
	cutoff := time.Now().Add(-maxAge)
	tag, err := s.pool.Exec(ctx,
		`UPDATE domains
		 SET status = 'disabled', is_active = FALSE, mx_checked_at = NOW()
		 WHERE status = 'pending' AND created_at < $1`,
		cutoff,
	)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

func (s *Store) PromoteDomainToActive(ctx context.Context, domainID int) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE domains
		 SET is_active = TRUE,
		     status = 'active',
		     disabled_by_admin = FALSE,
		     supports_single = CASE WHEN LEFT(domain, 2) <> '*.' THEN TRUE ELSE supports_single END,
		     supports_wildcard = CASE WHEN LEFT(domain, 2) = '*.' THEN TRUE ELSE supports_wildcard END,
		     mx_checked_at = NOW()
		 WHERE id = $1`,
		domainID,
	)
	return err
}

func (s *Store) TouchDomainCheckTime(ctx context.Context, domainID int) error {
	_, err := s.pool.Exec(ctx, `UPDATE domains SET mx_checked_at = NOW() WHERE id = $1`, domainID)
	return err
}

func (s *Store) DisableDomainMX(ctx context.Context, domainID int) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE domains SET is_active = FALSE, status = 'disabled', mx_checked_at = NOW() WHERE id = $1`,
		domainID,
	)
	return err
}

func (s *Store) CountMailboxesByDomain(ctx context.Context, domainID int) (int, error) {
	var total int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM mailboxes WHERE domain_id = $1`, domainID).Scan(&total)
	return total, err
}

func (s *Store) DeleteDomain(ctx context.Context, domainID int, force bool) error {
	if !force {
		tag, err := s.pool.Exec(ctx, `DELETE FROM domains WHERE id = $1`, domainID)
		if err != nil {
			if IsForeignKeyViolation(err) {
				return ErrForeignKeyViolation
			}
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM mailboxes WHERE domain_id = $1`, domainID); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `DELETE FROM domains WHERE id = $1`, domainID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return tx.Commit(ctx)
}

func (s *Store) ToggleDomain(ctx context.Context, domainID int, active bool) error {
	status := "disabled"
	disabledByAdmin := true
	if active {
		status = "active"
		disabledByAdmin = false
	}
	tag, err := s.pool.Exec(ctx,
		`UPDATE domains SET is_active = $1, status = $2, disabled_by_admin = $3 WHERE id = $4`,
		active, status, disabledByAdmin, domainID,
	)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) SetDomainAdminOnly(ctx context.Context, domainID int, adminOnly bool) error {
	tag, err := s.pool.Exec(ctx,
		`UPDATE domains SET admin_only = $1 WHERE id = $2`,
		adminOnly, domainID,
	)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (s *Store) BatchSetDomainsAdminOnly(ctx context.Context, ids []int, applyAll bool, adminOnly bool) (int64, error) {
	if applyAll {
		tag, err := s.pool.Exec(ctx, `UPDATE domains SET admin_only = $1`, adminOnly)
		if err != nil {
			return 0, err
		}
		return tag.RowsAffected(), nil
	}
	if len(ids) == 0 {
		return 0, nil
	}
	tag, err := s.pool.Exec(ctx, `UPDATE domains SET admin_only = $1 WHERE id = ANY($2)`, adminOnly, ids)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

func CheckDomainMX(ctx context.Context, domain, serverIP, smtpHostname string) (matched bool, mxHosts []string, status string) {
	lookupCtx, cancel := context.WithTimeout(ctx, mxLookupTimeout)
	defer cancel()

	resolver := &net.Resolver{}
	lookupDomain := DomainMXLookupName(domain)
	mxRecords, err := resolver.LookupMX(lookupCtx, lookupDomain)
	if err != nil {
		if lookupDomain != domain {
			return false, nil, fmt.Sprintf("DNS 查询失败: %v（通配探测域名 %s）", err, lookupDomain)
		}
		return false, nil, fmt.Sprintf("DNS 查询失败: %v", err)
	}
	if len(mxRecords) == 0 {
		if lookupDomain != domain {
			return false, nil, fmt.Sprintf("未找到 MX 记录，请先为通配子域配置 MX（探测域名 %s）", lookupDomain)
		}
		return false, nil, "未找到 MX 记录，请先配置 MX 记录"
	}

	targetHost := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(smtpHostname), "."))
	targetIP := strings.TrimSpace(serverIP)

	for _, mx := range mxRecords {
		host := strings.ToLower(strings.TrimSuffix(mx.Host, "."))
		mxHosts = append(mxHosts, host)

		if targetHost != "" && host == targetHost {
			if lookupDomain != domain {
				return true, mxHosts, fmt.Sprintf("通配 MX 主机名匹配：%s（探测 %s）", host, lookupDomain)
			}
			return true, mxHosts, fmt.Sprintf("MX 主机名匹配：%s", host)
		}

		if targetIP != "" {
			addrCtx, addrCancel := context.WithTimeout(lookupCtx, 3*time.Second)
			addrs, lookupErr := resolver.LookupHost(addrCtx, host)
			addrCancel()
			if lookupErr != nil {
				continue
			}
			for _, addr := range addrs {
				if addr == targetIP {
					if lookupDomain != domain {
						return true, mxHosts, fmt.Sprintf("通配 MX 记录匹配：%s（探测 %s -> %s）", host, lookupDomain, addr)
					}
					return true, mxHosts, fmt.Sprintf("MX 记录匹配：%s -> %s", host, addr)
				}
			}
		}
	}

	expect := targetIP
	if targetHost != "" && targetIP != "" {
		expect = fmt.Sprintf("%s / %s", targetHost, targetIP)
	} else if targetHost != "" {
		expect = targetHost
	}
	if lookupDomain != domain {
		return false, mxHosts, fmt.Sprintf("通配域名 MX(%s) 未指向本服务器(%s)，探测域名 %s", strings.Join(mxHosts, ","), expect, lookupDomain)
	}
	return false, mxHosts, fmt.Sprintf("MX 记录(%s) 未指向本服务器(%s)", strings.Join(mxHosts, ","), expect)
}
