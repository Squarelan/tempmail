package service

import (
	"context"
	"errors"
	"regexp"
	"strings"

	"tempmail/internal/model"
	"tempmail/internal/realtime"
	"tempmail/internal/store"

	"github.com/jackc/pgx/v5"
)

// DeliverLocalPartPattern 限制收件地址本地部分仅允许常见安全邮箱字符（排除单引号/双引号/尖括号等危险字符）
var DeliverLocalPartPattern = regexp.MustCompile(`^[a-z0-9._+-]{1,128}$`)

type DeliverResult struct {
	Status  string `json:"status"`
	Reason  string `json:"reason,omitempty"`
	EmailID string `json:"email_id,omitempty"`
}

type DeliverService struct {
	store *store.Store
	hub   *realtime.Hub
}

func NewDeliverService(s *store.Store, hub *realtime.Hub) *DeliverService {
	return &DeliverService{store: s, hub: hub}
}

func NormalizeEmailAddress(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}

func SplitAndValidateRecipient(value string) (localPart string, domain string, ok bool) {
	normalized := NormalizeEmailAddress(value)
	if len(normalized) > 320 {
		return "", "", false
	}
	localPart, domain, ok = strings.Cut(normalized, "@")
	if !ok || localPart == "" || domain == "" {
		return "", "", false
	}
	if strings.Contains(localPart, "@") || strings.Contains(domain, "@") {
		return "", "", false
	}
	if !DeliverLocalPartPattern.MatchString(localPart) {
		return "", "", false
	}
	if _, err := store.NormalizeManagedDomain(domain); err != nil {
		return "", "", false
	}
	return localPart, domain, true
}

func (svc *DeliverService) Deliver(ctx context.Context, req *model.DeliverEmailReq) (*DeliverResult, error) {
	recipient := NormalizeEmailAddress(req.Recipient)
	localPart, domainName, ok := SplitAndValidateRecipient(recipient)
	if !ok {
		return &DeliverResult{Status: "discarded", Reason: "invalid recipient"}, nil
	}

	domainRecord, err := svc.store.ResolveActiveDomain(ctx, domainName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return &DeliverResult{Status: "discarded", Reason: "inactive domain"}, nil
		}
		return nil, err
	}

	ttlMinutes := svc.store.GetMailboxTTLMinutes(ctx)
	policy := svc.store.GetUnknownRecipientPolicy(ctx)

	mailbox, err := svc.store.GetMailboxByFullAddress(ctx, recipient)
	switch {
	case err == nil:
		if mailbox.IsCatchall {
			if policy == store.UnknownRecipientPolicyAdminOnly {
				owner, ownerErr := svc.store.ResolveUnknownRecipientOwner(ctx, policy)
				if ownerErr != nil {
					return nil, ownerErr
				}
				if mailbox.AccountID != owner.ID {
					mailbox, err = svc.store.ReassignCatchallMailbox(ctx, mailbox.ID, owner.ID, ttlMinutes)
				} else {
					mailbox, err = svc.store.RefreshCatchallMailbox(ctx, mailbox.ID, ttlMinutes)
				}
			} else {
				mailbox, err = svc.store.RefreshCatchallMailbox(ctx, mailbox.ID, ttlMinutes)
			}
			if err != nil {
				return nil, err
			}
		}
	case errors.Is(err, pgx.ErrNoRows):
		owner, ownerErr := svc.store.ResolveUnknownRecipientOwner(ctx, policy)
		if ownerErr != nil {
			return nil, ownerErr
		}
		mailbox, err = svc.store.UpsertCatchallMailbox(ctx, owner.ID, localPart, domainRecord.ID, recipient, ttlMinutes)
		if err != nil {
			return nil, err
		}
	default:
		return nil, err
	}

	email, err := svc.store.InsertEmail(ctx, mailbox.ID, req.Sender, req.Subject, req.BodyText, req.BodyHTML, req.Raw)
	if err != nil {
		return nil, err
	}

	if svc.hub != nil {
		svc.hub.Publish(ctx, realtime.Event{
			Type:      "email",
			AccountID: mailbox.AccountID,
			MailboxID: mailbox.ID,
			Payload: map[string]any{
				"email_id":          email.ID.String(),
				"mailbox_id":        mailbox.ID.String(),
				"full_address":      mailbox.FullAddress,
				"sender":            email.Sender,
				"subject":           email.Subject,
				"verification_code": email.VerificationCode,
				"received_at":       email.ReceivedAt,
			},
		})
	}

	return &DeliverResult{Status: "delivered", EmailID: email.ID.String()}, nil
}
