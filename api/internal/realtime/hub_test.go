package realtime

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestHubLocalPubSub(t *testing.T) {
	hub := NewHub(nil)
	acctA := uuid.New()
	acctB := uuid.New()

	subA := hub.Subscribe(acctA)
	defer hub.Unsubscribe(subA)
	subB := hub.Subscribe(acctB)
	defer hub.Unsubscribe(subB)

	hub.Publish(context.Background(), Event{
		Type:      "email",
		AccountID: acctA,
		Payload:   map[string]any{"subject": "OTP 123456"},
	})

	select {
	case ev := <-subA.Ch:
		if ev.Type != "email" || ev.Payload["subject"] != "OTP 123456" {
			t.Fatalf("unexpected event: %+v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for event on subA")
	}

	select {
	case ev := <-subB.Ch:
		t.Fatalf("subB should not receive acctA event: %+v", ev)
	case <-time.After(50 * time.Millisecond):
	}
}
