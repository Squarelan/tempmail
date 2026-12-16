package middleware

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"tempmail/internal/model"
	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	AccountKey     = "account"
	authCacheTTL   = 45 * time.Second
	authCachePrefx = "auth:acct:"
)

func authCacheKey(apiKey string) string {
	sum := sha256.Sum256([]byte(apiKey))
	return authCachePrefx + hex.EncodeToString(sum[:])
}

// InvalidateAccountAuthCache 在账号删除、改角色或改配额时主动清除 Redis 认证缓存
func InvalidateAccountAuthCache(ctx context.Context, rdb *redis.Client, apiKey string) {
	if rdb == nil || apiKey == "" {
		return
	}
	_ = rdb.Del(ctx, authCacheKey(apiKey)).Err()
}

// Auth API Key 认证中间件（带 Redis 短缓存与可配置 Query 参数开关）
func Auth(s *store.Store, rdb *redis.Client, allowQueryKey bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		rawHeader := strings.TrimSpace(c.GetHeader("Authorization"))
		apiKey := ""
		if rawHeader != "" {
			if len(rawHeader) >= 7 && strings.EqualFold(rawHeader[:7], "Bearer ") {
				apiKey = strings.TrimSpace(rawHeader[7:])
			} else {
				apiKey = rawHeader
			}
		} else if allowQueryKey {
			apiKey = strings.TrimSpace(c.Query("api_key"))
		}

		if apiKey == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"code":  "UNAUTHORIZED",
				"error": "missing api key: use Authorization: Bearer <token>",
			})
			return
		}

		ctx := c.Request.Context()
		var account *model.Account

		if rdb != nil {
			if cached, err := rdb.Get(ctx, authCacheKey(apiKey)).Bytes(); err == nil {
				var a model.Account
				if jsonErr := json.Unmarshal(cached, &a); jsonErr == nil && a.IsActive {
					account = &a
				}
			}
		}

		if account == nil {
			dbAccount, err := s.GetAccountByAPIKey(ctx, apiKey)
			if err != nil {
				c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
					"code":  "UNAUTHORIZED",
					"error": "invalid api key",
				})
				return
			}
			account = dbAccount
			if rdb != nil {
				if encoded, err := json.Marshal(account); err == nil {
					_ = rdb.Set(ctx, authCacheKey(apiKey), encoded, authCacheTTL).Err()
				}
			}
		}

		c.Set(AccountKey, account)
		c.Next()
	}
}

func AdminOnly() gin.HandlerFunc {
	return func(c *gin.Context) {
		account := GetAccount(c)
		if account == nil || !account.IsAdmin {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"code":  "FORBIDDEN",
				"error": "admin access required",
			})
			return
		}
		c.Next()
	}
}

func GetAccount(c *gin.Context) *model.Account {
	val, exists := c.Get(AccountKey)
	if !exists {
		return nil
	}
	a, ok := val.(*model.Account)
	if !ok {
		return nil
	}
	return a
}
