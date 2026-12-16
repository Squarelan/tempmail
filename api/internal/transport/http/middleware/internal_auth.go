package middleware

import (
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

const InternalTokenHeader = "X-Internal-Token"

// InternalTokenAuth 保护 /internal/* 仅允许携带有效共享密钥的内部服务调用
func InternalTokenAuth(expectedSecret string) gin.HandlerFunc {
	expected := []byte(strings.TrimSpace(expectedSecret))

	return func(c *gin.Context) {
		if len(expected) == 0 {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{
				"code":  "INTERNAL_AUTH_MISCONFIGURED",
				"error": "internal authentication is not configured",
			})
			return
		}
		provided := []byte(strings.TrimSpace(c.GetHeader(InternalTokenHeader)))
		if len(provided) != len(expected) || subtle.ConstantTimeCompare(provided, expected) != 1 {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"code":  "UNAUTHORIZED",
				"error": "invalid internal token",
			})
			return
		}
		c.Next()
	}
}
