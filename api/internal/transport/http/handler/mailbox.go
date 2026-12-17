package handler

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"tempmail/internal/model"
	"tempmail/internal/realtime"
	"tempmail/internal/store"
	"tempmail/internal/transport/http/middleware"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type MailboxHandler struct {
	store *store.Store
	hub   *realtime.Hub
}

func NewMailboxHandler(s *store.Store, hub *realtime.Hub) *MailboxHandler {
	return &MailboxHandler{store: s, hub: hub}
}

var mailboxAddressPattern = regexp.MustCompile(`^[a-z0-9_-]{1,128}$`)

const autoSubdomainMaxAttempts = 24

var errAutoSubdomainExhausted = errors.New("auto_subdomain exhausted")

func generateAutoSubdomainHost(wildcardRule, subdomainMode string, wordlist []string) string {
	return fmt.Sprintf("%s.%s", store.GenerateSubdomainLabelWithWordlist(subdomainMode, wordlist), store.WildcardBaseDomain(wildcardRule))
}

func (h *MailboxHandler) createMailboxWithAutoSubdomain(
	c *gin.Context,
	account *model.Account,
	maxMailboxes int,
	address string,
	domainRecord *model.Domain,
	ttlMinutes int,
	isPermanent bool,
	subdomainMode string,
) (*model.Mailbox, string, error) {
	ctx := c.Request.Context()
	wordlist := h.store.GetSubdomainWordlist(ctx)
	for attempt := 0; attempt < autoSubdomainMaxAttempts; attempt++ {
		actualDomain := generateAutoSubdomainHost(domainRecord.Domain, subdomainMode, wordlist)
		fullAddress := fmt.Sprintf("%s@%s", address, actualDomain)

		mailbox, err := h.store.CreateMailboxAtomic(
			ctx, account.ID, account.IsAdmin, maxMailboxes,
			address, domainRecord.ID, fullAddress, ttlMinutes, isPermanent,
		)
		if err != nil {
			if store.IsUniqueViolation(err) {
				continue
			}
			return nil, "", err
		}
		return mailbox, actualDomain, nil
	}
	return nil, "", errAutoSubdomainExhausted
}

func (h *MailboxHandler) Create(c *gin.Context) {
	account := middleware.GetAccount(c)
	ctx := c.Request.Context()

	var req model.CreateMailboxReq
	if err := c.ShouldBindJSON(&req); err != nil && !errors.Is(err, io.EOF) {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid JSON payload")
		return
	}

	address := strings.TrimSpace(req.Address)
	if address == "" {
		address = store.GenerateRandomAddress()
	}
	address = strings.ToLower(address)
	if !mailboxAddressPattern.MatchString(address) {
		respondError(c, http.StatusBadRequest, "INVALID_ADDRESS", "invalid address: only lowercase letters, numbers, hyphen and underscore are allowed")
		return
	}

	if !account.IsAdmin {
		if _, exists := h.store.GetReservedMailboxAddresses(ctx)[address]; exists {
			respondError(c, http.StatusForbidden, "RESERVED_ADDRESS", "this mailbox address is reserved and can only be created by administrators")
			return
		}
	}

	ttlMinutes := h.store.GetMailboxTTLMinutes(ctx)
	maxMailboxes := h.store.GetMaxMailboxesPerUser(ctx)
	isPermanent := req.Permanent
	useAutoSubdomain := req.AutoSubdomain

	subdomainMode := store.NormalizeSubdomainGenerationMode(req.SubdomainMode)
	if strings.TrimSpace(req.SubdomainMode) != "" && subdomainMode == "" {
		respondError(c, http.StatusBadRequest, "INVALID_SUBDOMAIN_MODE", "invalid subdomain_mode: only random or wordlist are supported")
		return
	}
	if subdomainMode == "" {
		subdomainMode = store.SubdomainModeRandom
	}

	var domainRecord *model.Domain
	var targetDomain string

	if d := strings.TrimSpace(strings.ToLower(req.Domain)); d != "" {
		normalizedDomain, err := store.NormalizeManagedDomain(d)
		if err != nil {
			respondError(c, http.StatusBadRequest, "INVALID_DOMAIN", "invalid domain: "+err.Error())
			return
		}
		if store.IsWildcardDomain(normalizedDomain) {
			if !useAutoSubdomain {
				respondError(c, http.StatusBadRequest, "WILDCARD_REQUIRES_AUTO",
					"wildcard domain rules cannot be used directly; set auto_subdomain=true or specify a real subdomain such as inbox."+store.WildcardBaseDomain(normalizedDomain))
				return
			}
			found, err := h.store.GetDomainByName(ctx, normalizedDomain)
			if err != nil {
				respondError(c, http.StatusBadRequest, "DOMAIN_INACTIVE", "wildcard domain rule not found or not active: "+normalizedDomain)
				return
			}
			if found.AdminOnly && !account.IsAdmin {
				respondError(c, http.StatusForbidden, "DOMAIN_ADMIN_ONLY", "该域名仅限管理员使用")
				return
			}
			domainRecord = found
			targetDomain = normalizedDomain
		} else {
			if useAutoSubdomain {
				respondError(c, http.StatusBadRequest, "AUTO_REQUIRES_WILDCARD", "auto_subdomain requires domain to be a wildcard rule like *.example.com")
				return
			}
			found, err := h.store.ResolveActiveDomain(ctx, normalizedDomain)
			if err != nil {
				respondError(c, http.StatusBadRequest, "DOMAIN_INACTIVE", "domain not found or not active: "+normalizedDomain)
				return
			}
			if found.AdminOnly && !account.IsAdmin {
				respondError(c, http.StatusForbidden, "DOMAIN_ADMIN_ONLY", "该域名仅限管理员使用")
				return
			}
			domainRecord = found
			targetDomain = normalizedDomain
		}
	} else {
		if useAutoSubdomain {
			respondError(c, http.StatusBadRequest, "AUTO_REQUIRES_WILDCARD", "auto_subdomain requires domain to be a wildcard rule like *.example.com")
			return
		}
		// 优先使用管理员配置的 default_domain（若为活跃精确域名且当前账号有权限使用）
		if defDom, err := h.store.GetSetting(ctx, "default_domain"); err == nil {
			defDom = strings.TrimSpace(strings.ToLower(defDom))
			if defDom != "" && !store.IsWildcardDomain(defDom) {
				if found, err := h.store.GetDomainByName(ctx, defDom); err == nil {
					if account.IsAdmin || !found.AdminOnly {
						domainRecord = found
						targetDomain = found.Domain
					}
				}
			}
		}
		if domainRecord == nil {
			found, err := h.store.GetRandomActiveDomain(ctx, account.IsAdmin)
			if err != nil {
				if !account.IsAdmin {
					respondError(c, http.StatusForbidden, "NO_PUBLIC_DOMAINS", "当前暂无对普通用户开放的可用根域名，请指定可用域名或联系管理员")
					return
				}
				respondError(c, http.StatusServiceUnavailable, "NO_ACTIVE_DOMAINS", "no active domains available")
				return
			}
			domainRecord = found
			targetDomain = found.Domain
		}
	}

	if useAutoSubdomain {
		mailbox, generatedDomain, err := h.createMailboxWithAutoSubdomain(
			c, account, maxMailboxes, address, domainRecord, ttlMinutes, isPermanent, subdomainMode,
		)
		if err != nil {
			h.handleMailboxCreateError(c, err, account.PermanentMailboxQuota, maxMailboxes)
			return
		}
		c.JSON(http.StatusCreated, gin.H{
			"mailbox":          mailbox,
			"claimed":          false,
			"auto_subdomain":   true,
			"subdomain_mode":   subdomainMode,
			"generated_domain": generatedDomain,
			"message":          "wildcard subdomain allocated automatically",
		})
		return
	}

	fullAddress := fmt.Sprintf("%s@%s", address, targetDomain)
	existing, err := h.store.GetMailboxByFullAddress(ctx, fullAddress)
	switch {
	case err == nil:
		if existing.AccountID == account.ID {
			if existing.IsCatchall {
				mailbox, claimErr := h.store.ClaimCatchallMailboxAtomic(
					ctx, existing.ID, account.ID, account.IsAdmin, maxMailboxes, ttlMinutes, isPermanent,
				)
				if claimErr != nil {
					h.handleMailboxCreateError(c, claimErr, account.PermanentMailboxQuota, maxMailboxes)
					return
				}
				c.JSON(http.StatusOK, gin.H{
					"mailbox": mailbox,
					"claimed": true,
					"message": "catch-all mailbox converted to owned mailbox",
				})
				return
			}
			if isPermanent && !existing.IsPermanent {
				mailbox, updateErr := h.store.UpgradeMailboxPermanentAtomic(ctx, existing.ID, account.ID, account.IsAdmin)
				if updateErr != nil {
					h.handleMailboxCreateError(c, updateErr, account.PermanentMailboxQuota, maxMailboxes)
					return
				}
				c.JSON(http.StatusOK, gin.H{
					"mailbox": mailbox,
					"claimed": false,
					"message": "mailbox upgraded to permanent",
				})
				return
			}
			c.JSON(http.StatusOK, gin.H{
				"mailbox": existing,
				"claimed": false,
				"message": "mailbox already exists",
			})
			return
		}

		if existing.IsCatchall {
			policy := h.store.GetUnknownRecipientPolicy(ctx)
			if policy == store.UnknownRecipientPolicyAdminOnly && !account.IsAdmin {
				respondError(c, http.StatusConflict, "CATCHALL_ADMIN_ONLY", "unknown-recipient catch-all is in admin-only mode; normal users cannot claim this address")
				return
			}
			mailbox, claimErr := h.store.ClaimCatchallMailboxAtomic(
				ctx, existing.ID, account.ID, account.IsAdmin, maxMailboxes, ttlMinutes, isPermanent,
			)
			if claimErr != nil {
				h.handleMailboxCreateError(c, claimErr, account.PermanentMailboxQuota, maxMailboxes)
				return
			}
			c.JSON(http.StatusCreated, gin.H{
				"mailbox": mailbox,
				"claimed": true,
				"message": "catch-all mailbox claimed",
			})
			return
		}

		respondError(c, http.StatusConflict, "ADDRESS_TAKEN", "address already taken, try again")
		return

	case !errors.Is(err, pgx.ErrNoRows):
		respondInternalError(c, "lookup_mailbox", err)
		return
	}

	mailbox, err := h.store.CreateMailboxAtomic(
		ctx, account.ID, account.IsAdmin, maxMailboxes,
		address, domainRecord.ID, fullAddress, ttlMinutes, isPermanent,
	)
	if err != nil {
		h.handleMailboxCreateError(c, err, account.PermanentMailboxQuota, maxMailboxes)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"mailbox": mailbox,
		"claimed": false,
	})
}

func (h *MailboxHandler) handleMailboxCreateError(c *gin.Context, err error, permanentQuota, maxMailboxes int) {
	switch {
	case errors.Is(err, store.ErrMaxMailboxesReached):
		respondError(c, http.StatusConflict, "MAX_MAILBOXES_REACHED",
			fmt.Sprintf("已达到每账户最大邮箱数上限（%d 个），请先删除不用的邮箱", maxMailboxes))
	case errors.Is(err, store.ErrPermanentQuotaReached):
		respondError(c, http.StatusConflict, "PERMANENT_QUOTA_REACHED",
			fmt.Sprintf("永久邮箱额度已满（上限 %d 个）", permanentQuota))
	case errors.Is(err, errAutoSubdomainExhausted):
		respondError(c, http.StatusConflict, "AUTO_SUBDOMAIN_EXHAUSTED", "could not allocate a unique wildcard subdomain, please retry")
	case store.IsUniqueViolation(err):
		respondError(c, http.StatusConflict, "ADDRESS_TAKEN", "address already taken, try again")
	default:
		respondInternalError(c, "create_mailbox", err)
	}
}

func (h *MailboxHandler) List(c *gin.Context) {
	account := middleware.GetAccount(c)
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("size", "20"))
	query := strings.TrimSpace(c.DefaultQuery("q", ""))
	kind := strings.ToLower(strings.TrimSpace(c.DefaultQuery("kind", "all")))
	if page < 1 {
		page = 1
	}
	if size < 1 || size > 100 {
		size = 20
	}
	switch kind {
	case "", "all", "permanent", "temporary", "catchall":
	default:
		kind = "all"
	}

	mailboxes, total, err := h.store.ListMailboxes(c.Request.Context(), account.ID, page, size, query, kind)
	if err != nil {
		respondInternalError(c, "list_mailboxes", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":  mailboxes,
		"total": total,
		"page":  page,
		"size":  size,
	})
}

func (h *MailboxHandler) Delete(c *gin.Context) {
	account := middleware.GetAccount(c)
	id, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return
	}

	if err := h.store.DeleteMailbox(c.Request.Context(), id, account.ID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "mailbox not found")
			return
		}
		respondInternalError(c, "delete_mailbox", err)
		return
	}

	if h.hub != nil {
		h.hub.Publish(c.Request.Context(), realtime.Event{
			Type:      "mailbox",
			AccountID: account.ID,
			MailboxID: id,
			Payload:   map[string]any{"action": "deleted", "mailbox_id": id.String()},
		})
	}

	c.JSON(http.StatusOK, gin.H{"message": "mailbox deleted"})
}

// Renew 一键延长临时邮箱有效期（受 mailbox_max_ttl_minutes 最长存活上限保护）
func (h *MailboxHandler) Renew(c *gin.Context) {
	account := middleware.GetAccount(c)
	id, err := parseUUID(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid mailbox id")
		return
	}

	ctx := c.Request.Context()
	renewMins := h.store.GetMailboxRenewMinutes(ctx)
	maxTTLMins := h.store.GetMailboxMaxTTLMinutes(ctx)

	updated, capped, err := h.store.RenewMailbox(ctx, id, account.ID, renewMins, maxTTLMins)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "mailbox not found")
			return
		}
		respondInternalError(c, "renew_mailbox", err)
		return
	}
	if updated.IsPermanent {
		c.JSON(http.StatusOK, gin.H{
			"mailbox": updated,
			"capped":  false,
			"message": "永久邮箱无需续期",
		})
		return
	}

	if h.hub != nil {
		h.hub.Publish(ctx, realtime.Event{
			Type:      "mailbox",
			AccountID: account.ID,
			MailboxID: updated.ID,
			Payload: map[string]any{
				"action":     "renewed",
				"mailbox_id": updated.ID.String(),
				"expires_at": updated.ExpiresAt,
			},
		})
	}

	msg := fmt.Sprintf("已续期 %d 分钟", renewMins)
	if capped {
		msg = fmt.Sprintf("已续期至单个邮箱最长存活上限（%d 分钟）", maxTTLMins)
	}
	c.JSON(http.StatusOK, gin.H{
		"mailbox": updated,
		"capped":  capped,
		"message": msg,
	})
}
