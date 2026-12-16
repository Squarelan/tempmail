package handler

import (
	"errors"
	"net/http"

	"tempmail/internal/model"
	"tempmail/internal/service"
	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
)

type InternalHandler struct {
	store        *store.Store
	deliverSvc   *service.DeliverService
	maxBodyBytes int64
}

func NewInternalHandler(s *store.Store, deliverSvc *service.DeliverService, maxBodyBytes int64) *InternalHandler {
	return &InternalHandler{store: s, deliverSvc: deliverSvc, maxBodyBytes: maxBodyBytes}
}

func (h *InternalHandler) ListDomains(c *gin.Context) {
	domains, err := h.store.ListDomains(c.Request.Context())
	if err != nil {
		respondInternalError(c, "internal_list_domains", err)
		return
	}
	if domains == nil {
		domains = []model.Domain{}
	}
	c.JSON(http.StatusOK, gin.H{"domains": domains})
}

func (h *InternalHandler) Deliver(c *gin.Context) {
	if h.maxBodyBytes > 0 {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, h.maxBodyBytes)
	}

	var req model.DeliverEmailReq
	if err := c.ShouldBindJSON(&req); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			respondError(c, http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE", "email payload exceeds maximum allowed size")
			return
		}
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid delivery payload")
		return
	}

	res, err := h.deliverSvc.Deliver(c.Request.Context(), &req)
	if err != nil {
		respondInternalError(c, "internal_deliver", err)
		return
	}

	c.JSON(http.StatusOK, res)
}
