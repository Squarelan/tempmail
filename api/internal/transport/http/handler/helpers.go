package handler

import (
	"log/slog"
	"net/http"
	"regexp"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// UsernamePattern 仅允许安全 ASCII 标识符，彻底杜绝用户名注入与 XSS
var UsernamePattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{2,64}$`)

func parseUUID(s string) (uuid.UUID, error) {
	return uuid.Parse(s)
}

func respondError(c *gin.Context, status int, code, message string) {
	c.JSON(status, gin.H{
		"code":  code,
		"error": message,
	})
}

func respondInternalError(c *gin.Context, op string, err error) {
	slog.Error("internal api error", "op", op, "path", c.FullPath(), "err", err)
	c.JSON(http.StatusInternalServerError, gin.H{
		"code":  "INTERNAL_ERROR",
		"error": "internal server error",
	})
}
