package middleware

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

// Lua 原子固定窗口限速脚本：仅在窗口首次计数时设置 EXPIRE，防止高频请求无限续期锁死
var fixedWindowLua = redis.NewScript(`
local current = redis.call("INCR", KEYS[1])
if current == 1 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
    ttl = tonumber(ARGV[1])
end
return {current, ttl}
`)

type RateLimitSwitch interface {
	IsRateLimitEnabled(ctx context.Context) bool
}

type cachedToggle struct {
	mu        sync.RWMutex
	enabled   bool
	expiresAt time.Time
	source    RateLimitSwitch
}

func (ct *cachedToggle) IsEnabled(ctx context.Context) bool {
	if ct.source == nil {
		return true
	}
	now := time.Now()
	ct.mu.RLock()
	if now.Before(ct.expiresAt) {
		val := ct.enabled
		ct.mu.RUnlock()
		return val
	}
	ct.mu.RUnlock()

	val := ct.source.IsRateLimitEnabled(ctx)
	ct.mu.Lock()
	ct.enabled = val
	ct.expiresAt = now.Add(5 * time.Second)
	ct.mu.Unlock()
	return val
}

// AccountRateLimit 认证后的每账号原子限速（使用 account.ID 作为键，杜绝 Header 变体绕过，支持后台开关）
func AccountRateLimit(rdb *redis.Client, s *store.Store, limit int, window int) gin.HandlerFunc {
	toggle := &cachedToggle{source: s}
	return newRateLimitMiddleware(rdb, limit, window, toggle, func(c *gin.Context) string {
		if acct := GetAccount(c); acct != nil {
			return "rl:acct:" + acct.ID.String()
		}
		return "rl:ip:" + c.ClientIP()
	})
}

// IPRateLimit 公开接口的按 IP 原子限速（保护 /public/register 与 /public/stats）
func IPRateLimit(rdb *redis.Client, scope string, limit int, window int) gin.HandlerFunc {
	return newRateLimitMiddleware(rdb, limit, window, nil, func(c *gin.Context) string {
		return fmt.Sprintf("rl:pub:%s:%s", scope, c.ClientIP())
	})
}

func newRateLimitMiddleware(
	rdb *redis.Client,
	limit int,
	window int,
	toggle *cachedToggle,
	keyFn func(*gin.Context) string,
) gin.HandlerFunc {
	if limit <= 0 {
		limit = 60
	}
	if window <= 0 {
		window = 60
	}

	return func(c *gin.Context) {
		if rdb == nil {
			c.Next()
			return
		}
		if toggle != nil && !toggle.IsEnabled(c.Request.Context()) {
			c.Next()
			return
		}

		redisKey := keyFn(c)
		res, err := fixedWindowLua.Run(c.Request.Context(), rdb, []string{redisKey}, window).Int64Slice()
		if err != nil || len(res) < 2 {
			// Redis 故障时 fail-open，避免业务中断
			c.Next()
			return
		}

		count := res[0]
		ttl := res[1]
		if ttl < 0 {
			ttl = int64(window)
		}
		remaining := int64(limit) - count
		if remaining < 0 {
			remaining = 0
		}

		c.Header("X-RateLimit-Limit", fmt.Sprintf("%d", limit))
		c.Header("X-RateLimit-Remaining", fmt.Sprintf("%d", remaining))
		c.Header("X-RateLimit-Reset", fmt.Sprintf("%d", time.Now().Unix()+ttl))

		if count > int64(limit) {
			c.Header("Retry-After", fmt.Sprintf("%d", ttl))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"code":        "RATE_LIMIT_EXCEEDED",
				"error":       "rate limit exceeded",
				"limit":       limit,
				"retry_after": ttl,
			})
			return
		}

		c.Next()
	}
}
