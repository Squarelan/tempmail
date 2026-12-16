package handler

import (
	"net/http"
	"strconv"
	"strings"

	"tempmail/internal/store"
	"tempmail/internal/transport/http/middleware"

	"github.com/gin-gonic/gin"
)

type EmailHandler struct {
	store *store.Store
}

func NewEmailHandler(s *store.Store) *EmailHandler {
	return &EmailHandler{store: s}
}

func (h *EmailHandler) List(c *gin.Context) {
	account := middleware.GetAccount(c)
	mailboxID, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return
	}

	if _, err := h.store.GetMailbox(c.Request.Context(), mailboxID, account.ID); err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "mailbox not found")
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

	emails, total, err := h.store.ListEmails(c.Request.Context(), mailboxID, page, size, query)
	if err != nil {
		respondInternalError(c, "list_emails", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":  emails,
		"total": total,
		"page":  page,
		"size":  size,
	})
}

func (h *EmailHandler) Get(c *gin.Context) {
	account := middleware.GetAccount(c)
	mailboxID, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return
	}

	if _, err := h.store.GetMailbox(c.Request.Context(), mailboxID, account.ID); err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "mailbox not found")
		return
	}

	emailID, err := parseUUID(c.Param("email_id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid email id")
		return
	}

	email, err := h.store.GetEmail(c.Request.Context(), emailID, mailboxID)
	if err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "email not found")
		return
	}

	c.JSON(http.StatusOK, gin.H{"email": email})
}

func (h *EmailHandler) Delete(c *gin.Context) {
	account := middleware.GetAccount(c)
	mailboxID, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return
	}

	if _, err := h.store.GetMailbox(c.Request.Context(), mailboxID, account.ID); err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "mailbox not found")
		return
	}

	emailID, err := parseUUID(c.Param("email_id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid email id")
		return
	}

	if err := h.store.DeleteEmail(c.Request.Context(), emailID, mailboxID); err != nil {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "email not found")
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "email deleted"})
}
