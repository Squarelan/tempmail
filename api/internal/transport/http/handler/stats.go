package handler

import (
	"encoding/json"
	"net/http"
	"time"

	"tempmail/internal/model"
	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	statsCacheKey = "cache:stats:global"
	statsCacheTTL = 15 * time.Second
)

type StatsHandler struct {
	store *store.Store
	rdb   *redis.Client
}

func NewStatsHandler(s *store.Store, rdb *redis.Client) *StatsHandler {
	return &StatsHandler{store: s, rdb: rdb}
}

func (h *StatsHandler) Get(c *gin.Context) {
	ctx := c.Request.Context()

	if h.rdb != nil {
		if cached, err := h.rdb.Get(ctx, statsCacheKey).Bytes(); err == nil {
			var st model.Stats
			if json.Unmarshal(cached, &st) == nil {
				c.JSON(http.StatusOK, &st)
				return
			}
		}
	}

	stats, err := h.store.GetStats(ctx)
	if err != nil {
		respondInternalError(c, "get_stats", err)
		return
	}

	if h.rdb != nil {
		if encoded, err := json.Marshal(stats); err == nil {
			_ = h.rdb.Set(ctx, statsCacheKey, encoded, statsCacheTTL).Err()
		}
	}

	c.JSON(http.StatusOK, stats)
}
