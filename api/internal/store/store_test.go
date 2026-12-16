package store

import (
	"strings"
	"testing"
)

func TestNormalizeSubdomainGenerationMode(t *testing.T) {
	t.Parallel()
	cases := map[string]string{
		"":           SubdomainModeRandom,
		"random":     SubdomainModeRandom,
		"RANDOM":     SubdomainModeRandom,
		"wordlist":   SubdomainModeWordlist,
		" WORDLIST ": SubdomainModeWordlist,
		"custom":     "",
	}
	for input, expected := range cases {
		if got := NormalizeSubdomainGenerationMode(input); got != expected {
			t.Fatalf("NormalizeSubdomainGenerationMode(%q) = %q, want %q", input, got, expected)
		}
	}
}

func TestNormalizeSubdomainWordlist(t *testing.T) {
	t.Parallel()
	input := " Support-Center \napi\ninvalid_label\nsupport-center\nx\nmx\n"
	got := NormalizeSubdomainWordlist(input)
	want := "support-center\napi\nmx"
	if got != want {
		t.Fatalf("NormalizeSubdomainWordlist() = %q, want %q", got, want)
	}
}

func TestDomainNormalizationAndMatching(t *testing.T) {
	t.Parallel()
	if got, err := NormalizeManagedDomain("  *.Example.COM. "); err != nil || got != "*.example.com" {
		t.Fatalf("unexpected result: %q, err=%v", got, err)
	}
	if _, err := NormalizeManagedDomain("a.*.example.com"); err == nil {
		t.Fatal("expected error for non-leading wildcard")
	}
	if !DomainMatchesRule("*.example.com", "a.b.example.com") {
		t.Fatal("expected wildcard rule to match nested subdomain")
	}
	if DomainMatchesRule("*.example.com", "example.com") {
		t.Fatal("wildcard rule must not match apex domain")
	}
	if !DomainMatchesRule("mail.example.com", "mail.example.com") {
		t.Fatal("exact rule should match itself")
	}
}

func TestEscapeLikeAndTruncateRunes(t *testing.T) {
	t.Parallel()
	if got := EscapeLikePattern(`100%_a\b`); got != `100\%\_a\\b` {
		t.Fatalf("EscapeLikePattern = %q", got)
	}
	if got := TruncateRunes("你好世界\x00测试", 3); got != "你好世" {
		t.Fatalf("TruncateRunes = %q", got)
	}
	if got := TruncateRunes(strings.Repeat("a", 400), 320); len(got) != 320 {
		t.Fatalf("expected length 320, got %d", len(got))
	}
}

func TestExtractVerificationCode(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name     string
		subject  string
		bodyText string
		bodyHTML string
		want     string
	}{
		{
			name:     "chinese keyword",
			subject:  "登录提醒",
			bodyText: "您的验证码：839201，5分钟内有效。",
			want:     "839201",
		},
		{
			name:     "english verification code",
			subject:  "Verify your email",
			bodyText: "Your verification code is 492817. Do not share it.",
			want:     "492817",
		},
		{
			name:     "code before keyword",
			subject:  "Security alert",
			bodyText: "731924 is your security code for Example.",
			want:     "731924",
		},
		{
			name:     "html fallback",
			subject:  "GitHub OTP",
			bodyHTML: "<div><p>One-time code: <strong>552091</strong></p></div>",
			want:     "552091",
		},
		{
			name:     "no code in normal newsletter",
			subject:  "Weekly Digest 2026",
			bodyText: "Welcome to our annual report covering 2026 highlights.",
			want:     "",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ExtractVerificationCode(tc.subject, tc.bodyText, tc.bodyHTML); got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}
