package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"tempmail/internal/model"
	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type CatchallHandler struct {
	store *store.Store
}

func NewCatchallHandler(s *store.Store) *CatchallHandler {
	return &CatchallHandler{store: s}
}

func (h *CatchallHandler) ListMailboxes(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("size", "50"))
	query := strings.TrimSpace(c.DefaultQuery("q", ""))
	owner := strings.ToLower(strings.TrimSpace(c.DefaultQuery("owner", "all")))
	if page < 1 {
		page = 1
	}
	if size < 1 || size > 200 {
		size = 50
	}
	switch owner {
	case "", "all", "admin", "user", "system":
	default:
		owner = "all"
	}

	mailboxes, total, err := h.store.ListCatchallMailboxes(c.Request.Context(), page, size, query, owner)
	if err != nil {
		respondInternalError(c, "list_catchall_mailboxes", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":  mailboxes,
		"total": total,
		"page":  page,
		"size":  size,
	})
}

func (h *CatchallHandler) DeleteMailbox(c *gin.Context) {
	mailboxID, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return
	}

	if err := h.store.DeleteCatchallMailbox(c.Request.Context(), mailboxID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "catch-all mailbox not found")
			return
		}
		respondInternalError(c, "delete_catchall_mailbox", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "catch-all mailbox deleted"})
}

func (h *CatchallHandler) ListEmails(c *gin.Context) {
	mailbox, ok := h.requireCatchallMailbox(c)
	if !ok {
		return
	}

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("size", "20"))
	query := strings.TrimSpace(c.DefaultQuery("q", ""))
	if page < 1 {
		page = 1
	}
	if size < 1 || size > 100 {
		size = 20
	}

	emails, total, err := h.store.ListEmails(c.Request.Context(), mailbox.ID, page, size, query)
	if err != nil {
		respondInternalError(c, "list_catchall_emails", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":  emails,
		"total": total,
		"page":  page,
		"size":  size,
	})
}

func (h *CatchallHandler) GetEmail(c *gin.Context) {
	mailbox, ok := h.requireCatchallMailbox(c)
	if !ok {
		return
	}

	emailID, err := parseUUID(c.Param("email_id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid email id")
		return
	}

	email, err := h.store.GetEmail(c.Request.Context(), emailID, mailbox.ID)
	if err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "email not found")
		return
	}

	c.JSON(http.StatusOK, gin.H{"email": email})
}

func (h *CatchallHandler) DeleteEmail(c *gin.Context) {
	mailbox, ok := h.requireCatchallMailbox(c)
	if !ok {
		return
	}

	emailID, err := parseUUID(c.Param("email_id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid email id")
		return
	}

	if err := h.store.DeleteEmail(c.Request.Context(), emailID, mailbox.ID); err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "email not found")
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "email deleted"})
}

func (h *CatchallHandler) requireCatchallMailbox(c *gin.Context) (*model.Mailbox, bool) {
	mailboxID, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return nil, false
	}

	mailbox, err := h.store.GetMailboxByID(c.Request.Context(), mailboxID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "catch-all mailbox not found")
			return nil, false
		}
		respondInternalError(c, "get_catchall_mailbox", err)
		return nil, false
	}
	if !mailbox.IsCatchall {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "catch-all mailbox not found")
		return nil, false
	}
	return mailbox, true
}
