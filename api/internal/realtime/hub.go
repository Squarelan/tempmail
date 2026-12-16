package realtime

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

const redisChannel = "tempmail:sse:events"

type Event struct {
	Type      string         `json:"type"` // ready | email | mailbox | expired
	AccountID uuid.UUID      `json:"account_id"`
	MailboxID uuid.UUID      `json:"mailbox_id,omitempty"`
	Payload   map[string]any `json:"payload,omitempty"`
	Timestamp int64          `json:"timestamp"`
}

type Subscriber struct {
	AccountID uuid.UUID
	Ch        chan Event
}

type Hub struct {
	rdb  *redis.Client
	mu   sync.RWMutex
	subs map[uuid.UUID]map[*Subscriber]struct{}
}

func NewHub(rdb *redis.Client) *Hub {
	return &Hub{
		rdb:  rdb,
		subs: make(map[uuid.UUID]map[*Subscriber]struct{}),
	}
}

// Run 订阅 Redis Pub/Sub，实现跨实例 SSE 实时推送
func (h *Hub) Run(ctx context.Context) {
	if h.rdb == nil {
		<-ctx.Done()
		return
	}

	pubsub := h.rdb.Subscribe(ctx, redisChannel)
	defer pubsub.Close()

	ch := pubsub.Channel()
	slog.Info("realtime sse hub started", "channel", redisChannel)
	for {
		select {
		case <-ctx.Done():
			slog.Info("realtime sse hub stopped")
			return
		case msg, ok := <-ch:
			if !ok {
				return
			}
			var ev Event
			if err := json.Unmarshal([]byte(msg.Payload), &ev); err != nil {
				continue
			}
			h.dispatchLocal(ev)
		}
	}
}

func (h *Hub) Subscribe(accountID uuid.UUID) *Subscriber {
	sub := &Subscriber{
		AccountID: accountID,
		Ch:        make(chan Event, 32),
	}
	h.mu.Lock()
	if h.subs[accountID] == nil {
		h.subs[accountID] = make(map[*Subscriber]struct{})
	}
	h.subs[accountID][sub] = struct{}{}
	h.mu.Unlock()
	return sub
}

func (h *Hub) Unsubscribe(sub *Subscriber) {
	h.mu.Lock()
	if set, ok := h.subs[sub.AccountID]; ok {
		delete(set, sub)
		if len(set) == 0 {
			delete(h.subs, sub.AccountID)
		}
	}
	h.mu.Unlock()
}

// Publish 发布实时事件（优先经 Redis Pub/Sub 跨实例广播，无 Redis 时本地直投）
func (h *Hub) Publish(ctx context.Context, ev Event) {
	if ev.Timestamp == 0 {
		ev.Timestamp = time.Now().Unix()
	}
	if h.rdb == nil {
		h.dispatchLocal(ev)
		return
	}
	encoded, err := json.Marshal(ev)
	if err != nil {
		return
	}
	if err := h.rdb.Publish(ctx, redisChannel, encoded).Err(); err != nil {
		h.dispatchLocal(ev)
	}
}

func (h *Hub) dispatchLocal(ev Event) {
	h.mu.RLock()
	set := h.subs[ev.AccountID]
	for sub := range set {
		select {
		case sub.Ch <- ev:
		default:
			// 慢客户端丢弃旧事件，不阻塞主投递链路
		}
	}
	h.mu.RUnlock()
}
