package model

import (
	"time"

	"github.com/google/uuid"
)

type Account struct {
	ID                    uuid.UUID `json:"id"`
	Username              string    `json:"username"`
	Email                 string    `json:"email,omitempty"`
	APIKey                string    `json:"api_key"`
	GitHubID              *string   `json:"github_id,omitempty"`
	LinuxDOID             *string   `json:"linuxdo_id,omitempty"`
	IsAdmin               bool      `json:"is_admin"`
	IsActive              bool      `json:"is_active"`
	IsSystem              bool      `json:"is_system"`
	PermanentMailboxQuota int       `json:"permanent_mailbox_quota"`
	CreatedAt             time.Time `json:"created_at"`
	UpdatedAt             time.Time `json:"updated_at"`
}

type Domain struct {
	ID               int        `json:"id"`
	Domain           string     `json:"domain"`
	IsActive         bool       `json:"is_active"`
	Status           string     `json:"status"` // active | pending | disabled
	DisabledByAdmin  bool       `json:"disabled_by_admin"`
	AdminOnly        bool       `json:"admin_only"`
	SubmittedBy      *uuid.UUID `json:"submitted_by,omitempty"`
	SupportsSingle   bool       `json:"supports_single"`
	SupportsWildcard bool       `json:"supports_wildcard"`
	CreatedAt        time.Time  `json:"created_at"`
	MxCheckedAt      *time.Time `json:"mx_checked_at,omitempty"`
}

type Stats struct {
	TotalMailboxes      int   `json:"total_mailboxes"`
	ActiveMailboxes     int   `json:"active_mailboxes"`
	TotalEmails         int   `json:"total_emails"`
	TotalEmailsReceived int64 `json:"total_emails_received"`
	ActiveDomains       int   `json:"active_domains"`
	PendingDomains      int   `json:"pending_domains"`
	TotalAccounts       int   `json:"total_accounts"`
}

type Mailbox struct {
	ID                 uuid.UUID  `json:"id"`
	AccountID          uuid.UUID  `json:"account_id"`
	Address            string     `json:"address"`
	DomainID           int        `json:"domain_id"`
	FullAddress        string     `json:"full_address"`
	IsCatchall         bool       `json:"is_catchall"`
	IsPermanent        bool       `json:"is_permanent"`
	EmailCount         int        `json:"email_count"`
	ReceivedEmailCount int64      `json:"received_email_count"`
	CreatedAt          time.Time  `json:"created_at"`
	ExpiresAt          *time.Time `json:"expires_at,omitempty"`
}

type Email struct {
	ID               uuid.UUID `json:"id"`
	MailboxID        uuid.UUID `json:"mailbox_id"`
	Sender           string    `json:"sender"`
	Subject          string    `json:"subject"`
	BodyText         string    `json:"body_text"`
	BodyHTML         string    `json:"body_html"`
	RawMessage       string    `json:"raw_message,omitempty"`
	VerificationCode string    `json:"verification_code,omitempty"`
	SizeBytes        int       `json:"size_bytes"`
	ReceivedAt       time.Time `json:"received_at"`
}

type EmailSummary struct {
	ID               uuid.UUID `json:"id"`
	Sender           string    `json:"sender"`
	Subject          string    `json:"subject"`
	VerificationCode string    `json:"verification_code,omitempty"`
	SizeBytes        int       `json:"size_bytes"`
	ReceivedAt       time.Time `json:"received_at"`
}

type CatchallMailboxSummary struct {
	ID             uuid.UUID  `json:"id"`
	AccountID      uuid.UUID  `json:"account_id"`
	OwnerUsername  string     `json:"owner_username"`
	OwnerIsAdmin   bool       `json:"owner_is_admin"`
	OwnerIsSystem  bool       `json:"owner_is_system"`
	Address        string     `json:"address"`
	DomainID       int        `json:"domain_id"`
	FullAddress    string     `json:"full_address"`
	IsCatchall     bool       `json:"is_catchall"`
	EmailCount     int        `json:"email_count"`
	LastReceivedAt *time.Time `json:"last_received_at,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	ExpiresAt      *time.Time `json:"expires_at,omitempty"`
}

type DNSRecord struct {
	Type        string `json:"type"`
	Host        string `json:"host"`
	Value       string `json:"value"`
	Priority    int    `json:"priority,omitempty"`
	Description string `json:"description,omitempty"`
}

type CreateMailboxReq struct {
	Address       string `json:"address,omitempty"`
	Domain        string `json:"domain,omitempty"`
	Permanent     bool   `json:"permanent,omitempty"`
	AutoSubdomain bool   `json:"auto_subdomain,omitempty"`
	SubdomainMode string `json:"subdomain_mode,omitempty"`
}

type DeliverEmailReq struct {
	Recipient string `json:"recipient" binding:"required"`
	Sender    string `json:"sender"`
	Subject   string `json:"subject"`
	BodyText  string `json:"body_text"`
	BodyHTML  string `json:"body_html"`
	Raw       string `json:"raw"`
}
