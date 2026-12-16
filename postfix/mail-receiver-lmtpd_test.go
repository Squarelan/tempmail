package main

import (
	"bytes"
	"encoding/base64"
	"strings"
	"testing"

	"golang.org/x/text/encoding/simplifiedchinese"
	"golang.org/x/text/transform"
)

func TestParseRawEmailGBKAndRFC2047(t *testing.T) {
	gbkBytes, _, err := transform.Bytes(simplifiedchinese.GBK.NewEncoder(), []byte("您的验证码：654321"))
	if err != nil {
		t.Fatalf("encode gbk: %v", err)
	}
	subjGBK, _, _ := transform.Bytes(simplifiedchinese.GBK.NewEncoder(), []byte("安全登录验证"))
	encodedSubj := "=?GBK?B?" + base64.StdEncoding.EncodeToString(subjGBK) + "?="

	var raw bytes.Buffer
	raw.WriteString("From: " + strings.Repeat("a", 400) + "@example.com\r\n")
	raw.WriteString("Subject: " + encodedSubj + "\r\n")
	raw.WriteString("Content-Type: text/plain; charset=gbk\r\n")
	raw.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
	raw.WriteString(base64.StdEncoding.EncodeToString(gbkBytes))

	parsed := parseRawEmail(raw.Bytes(), "fallback@example.com")
	if len([]rune(parsed.Sender)) != maxSenderRunes {
		t.Fatalf("expected sender truncated to %d, got %d", maxSenderRunes, len([]rune(parsed.Sender)))
	}
	if parsed.Subject != "安全登录验证" {
		t.Fatalf("unexpected decoded subject: %q", parsed.Subject)
	}
	if !strings.Contains(parsed.BodyText, "654321") || !strings.Contains(parsed.BodyText, "验证码") {
		t.Fatalf("unexpected decoded body: %q", parsed.BodyText)
	}
}
