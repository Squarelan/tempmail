package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestInternalTokenAuth(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/internal/test", InternalTokenAuth("super-secret-token"), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	// 缺失 token -> 401
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/internal/test", nil)
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing token, got %d", w.Code)
	}

	// 错误 token -> 401
	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/internal/test", nil)
	req.Header.Set(InternalTokenHeader, "wrong-token")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for wrong token, got %d", w.Code)
	}

	// 正确 token -> 200
	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/internal/test", nil)
	req.Header.Set(InternalTokenHeader, "super-secret-token")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid token, got %d", w.Code)
	}
}
