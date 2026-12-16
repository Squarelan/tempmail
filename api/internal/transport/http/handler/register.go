package handler

import (
	"net/http"
	"strings"

	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
)

type RegisterHandler struct {
	store *store.Store
}

func NewRegisterHandler(s *store.Store) *RegisterHandler {
	return &RegisterHandler{store: s}
}

func (h *RegisterHandler) Register(c *gin.Context) {
	regOpen, err := h.store.GetSetting(c.Request.Context(), "registration_open")
	if err != nil || regOpen != "true" {
		respondError(c, http.StatusForbidden, "REGISTRATION_CLOSED", "registration is currently closed")
		return
	}

	var req struct {
		Username string `json:"username" binding:"required"`
		Email    string `json:"email"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "username is required")
		return
	}

	username := strings.TrimSpace(req.Username)
	if !UsernamePattern.MatchString(username) {
		respondError(c, http.StatusBadRequest, "INVALID_USERNAME", "username must be 2-64 characters using only letters, numbers, hyphen and underscore")
		return
	}

	account, err := h.store.CreateAccount(c.Request.Context(), username, req.Email, false)
	if err != nil {
		if store.IsUniqueViolation(err) {
			respondError(c, http.StatusConflict, "USERNAME_EXISTS", "username already exists")
			return
		}
		respondInternalError(c, "public_register", err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":                      account.ID,
		"username":                account.Username,
		"api_key":                 account.APIKey,
		"permanent_mailbox_quota": account.PermanentMailboxQuota,
		"message":                 "registration successful — save your API key, it won't be shown again",
	})
}
