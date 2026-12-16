package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"tempmail/internal/store"
	"tempmail/internal/transport/http/middleware"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

type AccountHandler struct {
	store *store.Store
	rdb   *redis.Client
}

func NewAccountHandler(s *store.Store, rdb *redis.Client) *AccountHandler {
	return &AccountHandler{store: s, rdb: rdb}
}

func (h *AccountHandler) Create(c *gin.Context) {
	var req struct {
		Username string `json:"username" binding:"required"`
		Email    string `json:"email"`
		IsAdmin  bool   `json:"is_admin"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid request payload")
		return
	}

	username := strings.TrimSpace(req.Username)
	if !UsernamePattern.MatchString(username) {
		respondError(c, http.StatusBadRequest, "INVALID_USERNAME", "username must be 2-64 characters using only letters, numbers, hyphen and underscore")
		return
	}

	account, err := h.store.CreateAccount(c.Request.Context(), username, req.Email, req.IsAdmin)
	if err != nil {
		if store.IsUniqueViolation(err) {
			respondError(c, http.StatusConflict, "USERNAME_EXISTS", "username already exists")
			return
		}
		respondInternalError(c, "create_account", err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":                      account.ID,
		"username":                account.Username,
		"api_key":                 account.APIKey,
		"is_admin":                account.IsAdmin,
		"is_system":               account.IsSystem,
		"permanent_mailbox_quota": account.PermanentMailboxQuota,
	})
}

func (h *AccountHandler) List(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("size", "20"))
	query := strings.TrimSpace(c.DefaultQuery("q", ""))
	role := strings.ToLower(strings.TrimSpace(c.DefaultQuery("role", "all")))
	if page < 1 {
		page = 1
	}
	if size < 1 || size > 100 {
		size = 20
	}
	switch role {
	case "", "all", "admin", "user", "system":
	default:
		role = "all"
	}

	accounts, total, err := h.store.ListAccounts(c.Request.Context(), page, size, query, role)
	if err != nil {
		respondInternalError(c, "list_accounts", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":  accounts,
		"total": total,
		"page":  page,
		"size":  size,
	})
}

func (h *AccountHandler) Delete(c *gin.Context) {
	id, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid account id")
		return
	}

	target, err := h.store.GetAccountByID(c.Request.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "account not found")
			return
		}
		respondInternalError(c, "get_account", err)
		return
	}
	if target.IsSystem {
		respondError(c, http.StatusBadRequest, "SYSTEM_ACCOUNT", "system account cannot be deleted")
		return
	}

	catchallCount, err := h.store.CountCatchallMailboxesByAccount(c.Request.Context(), id)
	if err != nil {
		respondInternalError(c, "count_catchall", err)
		return
	}
	if catchallCount > 0 {
		respondError(c, http.StatusBadRequest, "OWNS_CATCHALL", "account still owns catch-all mailboxes; clear or claim them first")
		return
	}

	if target.IsAdmin && target.IsActive {
		activeAdmins, err := h.store.CountActiveAdmins(c.Request.Context())
		if err != nil {
			respondInternalError(c, "count_admins", err)
			return
		}
		if activeAdmins <= 1 {
			respondError(c, http.StatusBadRequest, "LAST_ADMIN", "at least one active admin account must remain")
			return
		}
	}

	if err := h.store.DeleteAccount(c.Request.Context(), id); err != nil {
		respondInternalError(c, "delete_account", err)
		return
	}
	middleware.InvalidateAccountAuthCache(c.Request.Context(), h.rdb, target.APIKey)
	_ = h.clearCatchallAdminSettingIfMatches(c, id.String())

	c.JSON(http.StatusOK, gin.H{"message": "account deleted"})
}

func (h *AccountHandler) SetAdmin(c *gin.Context) {
	id, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid account id")
		return
	}

	target, err := h.store.GetAccountByID(c.Request.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "account not found")
			return
		}
		respondInternalError(c, "get_account", err)
		return
	}
	if target.IsSystem {
		respondError(c, http.StatusBadRequest, "SYSTEM_ACCOUNT", "system account cannot change admin role")
		return
	}

	var req struct {
		IsAdmin bool `json:"is_admin"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid request payload")
		return
	}

	if target.IsAdmin == req.IsAdmin {
		c.JSON(http.StatusOK, gin.H{"message": "account role unchanged", "account": target})
		return
	}

	if !req.IsAdmin {
		catchallCount, err := h.store.CountCatchallMailboxesByAccount(c.Request.Context(), id)
		if err != nil {
			respondInternalError(c, "count_catchall", err)
			return
		}
		if catchallCount > 0 {
			respondError(c, http.StatusBadRequest, "OWNS_CATCHALL", "account still owns catch-all mailboxes; cannot remove admin role")
			return
		}
		if target.IsActive {
			activeAdmins, err := h.store.CountActiveAdmins(c.Request.Context())
			if err != nil {
				respondInternalError(c, "count_admins", err)
				return
			}
			if activeAdmins <= 1 {
				respondError(c, http.StatusBadRequest, "LAST_ADMIN", "at least one active admin account must remain")
				return
			}
		}
	}

	account, err := h.store.SetAccountAdmin(c.Request.Context(), id, req.IsAdmin)
	if err != nil {
		respondInternalError(c, "set_admin", err)
		return
	}
	middleware.InvalidateAccountAuthCache(c.Request.Context(), h.rdb, account.APIKey)
	if !req.IsAdmin {
		_ = h.clearCatchallAdminSettingIfMatches(c, id.String())
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "account role updated",
		"account": account,
	})
}

func (h *AccountHandler) SetPermanentQuota(c *gin.Context) {
	id, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid account id")
		return
	}

	target, err := h.store.GetAccountByID(c.Request.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "account not found")
			return
		}
		respondInternalError(c, "get_account", err)
		return
	}
	if target.IsSystem {
		respondError(c, http.StatusBadRequest, "SYSTEM_ACCOUNT", "system account quota cannot be changed")
		return
	}

	var req struct {
		PermanentMailboxQuota int `json:"permanent_mailbox_quota"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid request payload")
		return
	}
	if req.PermanentMailboxQuota < 0 || req.PermanentMailboxQuota > 100000 {
		respondError(c, http.StatusBadRequest, "INVALID_QUOTA", "permanent_mailbox_quota must be between 0 and 100000")
		return
	}

	account, err := h.store.SetAccountPermanentQuota(c.Request.Context(), id, req.PermanentMailboxQuota)
	if err != nil {
		respondInternalError(c, "set_quota", err)
		return
	}
	middleware.InvalidateAccountAuthCache(c.Request.Context(), h.rdb, account.APIKey)

	c.JSON(http.StatusOK, gin.H{
		"message": "permanent mailbox quota updated",
		"account": account,
	})
}

func (h *AccountHandler) Me(c *gin.Context) {
	account := middleware.GetAccount(c)
	ctx := c.Request.Context()

	permanentCount, err := h.store.CountPermanentMailboxesByAccount(ctx, account.ID)
	if err != nil {
		respondInternalError(c, "count_permanent", err)
		return
	}
	activeCount, err := h.store.CountActiveMailboxesByAccount(ctx, account.ID)
	if err != nil {
		respondInternalError(c, "count_active", err)
		return
	}
	maxMailboxes := h.store.GetMaxMailboxesPerUser(ctx)

	c.JSON(http.StatusOK, gin.H{
		"id":                      account.ID,
		"username":                account.Username,
		"email":                   account.Email,
		"is_admin":                account.IsAdmin,
		"is_system":               account.IsSystem,
		"permanent_mailbox_quota": account.PermanentMailboxQuota,
		"permanent_mailbox_count": permanentCount,
		"mailbox_count":           activeCount,
		"max_mailboxes_per_user":  maxMailboxes,
		"created_at":              account.CreatedAt,
	})
}

func (h *AccountHandler) clearCatchallAdminSettingIfMatches(c *gin.Context, accountID string) error {
	value, err := h.store.GetSetting(c.Request.Context(), "catchall_admin_account_id")
	if err != nil || value != accountID {
		return nil
	}
	return h.store.SetSetting(c.Request.Context(), "catchall_admin_account_id", "")
}
