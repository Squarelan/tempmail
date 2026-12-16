package handler

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"tempmail/internal/realtime"
	"tempmail/internal/store"
	"tempmail/internal/transport/http/middleware"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

const (
	sseTicketPrefix = "sse:ticket:"
	sseTicketTTL    = 30 * time.Second
)

type LiveHandler struct {
	hub   *realtime.Hub
	rdb   *redis.Client
	store *store.Store
}

func NewLiveHandler(hub *realtime.Hub, rdb *redis.Client, s *store.Store) *LiveHandler {
	return &LiveHandler{hub: hub, rdb: rdb, store: s}
}

// CreateTicket 签发 30 秒一次性 SSE 连接票据，避免把永久 API Key 暴露在 EventSource URL 中
func (h *LiveHandler) CreateTicket(c *gin.Context) {
	account := middleware.GetAccount(c)
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		respondInternalError(c, "sse_ticket_rand", err)
		return
	}
	ticket := hex.EncodeToString(b)

	if h.rdb != nil {
		if err := h.rdb.Set(c.Request.Context(), sseTicketPrefix+ticket, account.ID.String(), sseTicketTTL).Err(); err != nil {
			respondInternalError(c, "sse_ticket_store", err)
			return
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"ticket":     ticket,
		"expires_in": int(sseTicketTTL.Seconds()),
	})
}

// Stream 建立 SSE 实时事件流（支持 Authorization: Bearer 或一次性 ?ticket=）
func (h *LiveHandler) Stream(c *gin.Context) {
	accountID, ok := h.authenticateStream(c)
	if !ok {
		respondError(c, http.StatusUnauthorized, "UNAUTHORIZED", "valid bearer token or sse ticket required")
		return
	}

	c.Writer.Header().Set("Content-Type", "text/event-stream")
	c.Writer.Header().Set("Cache-Control", "no-cache, no-transform")
	c.Writer.Header().Set("Connection", "keep-alive")
	c.Writer.Header().Set("X-Accel-Buffering", "no")

	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		respondError(c, http.StatusInternalServerError, "STREAM_UNSUPPORTED", "streaming unsupported")
		return
	}

	sub := h.hub.Subscribe(accountID)
	defer h.hub.Unsubscribe(sub)

	writeEvent := func(eventName string, payload any) error {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		if _, err := fmt.Fprintf(c.Writer, "event: %s\ndata: %s\n\n", eventName, encoded); err != nil {
			return err
		}
		flusher.Flush()
		return nil
	}

	_ = writeEvent("ready", gin.H{"account_id": accountID.String(), "time": time.Now().Unix()})

	heartbeat := time.NewTicker(25 * time.Second)
	defer heartbeat.Stop()

	ctx := c.Request.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case <-heartbeat.C:
			if _, err := fmt.Fprint(c.Writer, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		case ev := <-sub.Ch:
			if err := writeEvent(ev.Type, ev); err != nil {
				return
			}
		}
	}
}

func (h *LiveHandler) authenticateStream(c *gin.Context) (uuid.UUID, bool) {
	// 1. 优先检查一次性 ?ticket=
	if ticket := strings.TrimSpace(c.Query("ticket")); ticket != "" && h.rdb != nil {
		rawID, err := h.rdb.GetDel(c.Request.Context(), sseTicketPrefix+ticket).Result()
		if err == nil {
			if id, parseErr := uuid.Parse(rawID); parseErr == nil {
				return id, true
			}
		}
	}

	// 2. 支持标准 Authorization: Bearer <token>
	rawHeader := strings.TrimSpace(c.GetHeader("Authorization"))
	if rawHeader != "" {
		token := rawHeader
		if len(rawHeader) >= 7 && strings.EqualFold(rawHeader[:7], "Bearer ") {
			token = strings.TrimSpace(rawHeader[7:])
		}
		if token != "" {
			if acct, err := h.store.GetAccountByAPIKey(c.Request.Context(), token); err == nil {
				return acct.ID, true
			}
		}
	}

	return uuid.Nil, false
}
