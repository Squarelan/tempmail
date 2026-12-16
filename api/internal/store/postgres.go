package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrUniqueViolation       = errors.New("unique constraint violation")
	ErrForeignKeyViolation   = errors.New("foreign key constraint violation")
	ErrMaxMailboxesReached   = errors.New("max mailboxes per user reached")
	ErrPermanentQuotaReached = errors.New("permanent mailbox quota reached")
	ErrDomainDisabledByAdmin = errors.New("domain disabled by administrator")
)

type Store struct {
	pool *pgxpool.Pool
}

// New 创建带连接池的 Store（兼容 PgBouncer transaction 模式，避免 SimpleProtocol 内存膨胀）
func New(ctx context.Context, dsn string) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, fmt.Errorf("parse dsn: %w", err)
	}

	cfg.MaxConns = 100
	cfg.MinConns = 10
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 2 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second

	// QueryExecModeExec 使用匿名 Parse("")/Bind/Execute 协议，
	// 既兼容 PgBouncer transaction 模式，又避免 SimpleProtocol 客户端拼大字符串带来的双倍内存拷贝。
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect db: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping db: %w", err)
	}

	return &Store{pool: pool}, nil
}

func (s *Store) Close() {
	s.pool.Close()
}

func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

// EscapeLikePattern 转义 ILIKE 查询中的通配符，防止用户输入 % / _ 干扰匹配
func EscapeLikePattern(input string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(input)
}

// IsUniqueViolation 判断是否为 PostgreSQL 唯一键冲突 (SQLSTATE 23505)
func IsUniqueViolation(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, ErrUniqueViolation) {
		return true
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "duplicate") || strings.Contains(msg, "unique")
}

// IsForeignKeyViolation 判断是否为 PostgreSQL 外键约束冲突 (SQLSTATE 23503)
func IsForeignKeyViolation(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, ErrForeignKeyViolation) {
		return true
	}
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23503"
}

// TruncateRunes 按 Unicode 字符数安全截断，避免截断多字节 UTF-8 字符
func TruncateRunes(value string, maxRunes int) string {
	value = strings.ReplaceAll(value, "\x00", "")
	if maxRunes <= 0 || len(value) <= maxRunes {
		return value
	}
	runes := []rune(value)
	if len(runes) <= maxRunes {
		return value
	}
	return string(runes[:maxRunes])
}

// ==================== 随机生成工具 ====================

func generateAPIKey() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		panic(fmt.Sprintf("crypto/rand failed: %v", err))
	}
	return "tm_" + hex.EncodeToString(b)
}

func GenerateRandomAddress() string {
	return generateRandomToken(10)
}

func GenerateRandomSubdomainLabel() string {
	return generateRandomToken(8)
}

func generateRandomToken(length int) string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789"
	result := make([]byte, length)
	max := big.NewInt(int64(len(chars)))
	for i := range result {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			panic(fmt.Sprintf("crypto/rand failed: %v", err))
		}
		result[i] = chars[n.Int64()]
	}
	return string(result)
}

// ==================== 验证码自动提取 ====================

var (
	codeKeywordBeforeRe = regexp.MustCompile(`(?i)(?:验证码|校验码|动态码|安全码|确认码|一次性密码|verification\s*code|security\s*code|confirm(?:ation)?\s*code|passcode|one[- ]time\s*(?:code|password)|otp|pin\s*code|login\s*code|sign[- ]in\s*code|code\s*(?:is|:))\s*[:：#\-]?\s*([0-9]{4,8})\b`)
	codeKeywordAfterRe  = regexp.MustCompile(`(?i)\b([0-9]{4,8})\s*(?:是你的|为您的|is your)\s*(?:验证码|校验码|动态码|verification\s*code|security\s*code|otp|passcode)`)
	standalone6DigitRe  = regexp.MustCompile(`(?:^|[\s:：>(\[【])([0-9]{6})(?:$|[\s.,，。!<)\]】])`)
	htmlTagStripRe      = regexp.MustCompile(`<[^>]+>`)
)

// ExtractVerificationCode 从主题/纯文本/HTML 正文中启发式提取 4~8 位数字验证码
func ExtractVerificationCode(subject, bodyText, bodyHTML string) string {
	candidates := []string{subject, bodyText}
	if bodyText == "" && bodyHTML != "" {
		stripped := htmlTagStripRe.ReplaceAllString(bodyHTML, " ")
		candidates = append(candidates, stripped)
	}

	for _, text := range candidates {
		if strings.TrimSpace(text) == "" {
			continue
		}
		if m := codeKeywordBeforeRe.FindStringSubmatch(text); len(m) == 2 {
			return m[1]
		}
		if m := codeKeywordAfterRe.FindStringSubmatch(text); len(m) == 2 {
			return m[1]
		}
	}

	// 回退：若主题包含常见验证词且正文出现独立 6 位数字，提取之
	lowerSub := strings.ToLower(subject)
	hasVerifyHint := strings.Contains(lowerSub, "verif") ||
		strings.Contains(lowerSub, "code") ||
		strings.Contains(lowerSub, "otp") ||
		strings.Contains(lowerSub, "login") ||
		strings.Contains(lowerSub, "sign") ||
		strings.Contains(subject, "验证") ||
		strings.Contains(subject, "登录") ||
		strings.Contains(subject, "注册") ||
		strings.Contains(subject, "安全")
	if hasVerifyHint {
		for _, text := range candidates {
			if m := standalone6DigitRe.FindStringSubmatch(text); len(m) == 2 {
				return m[1]
			}
		}
	}

	return ""
}
