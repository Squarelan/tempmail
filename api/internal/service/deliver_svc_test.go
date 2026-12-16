package service

import "testing"

func TestSplitAndValidateRecipient(t *testing.T) {
	t.Parallel()

	valid := []struct {
		raw    string
		local  string
		domain string
	}{
		{"Test.User+1@Example.COM", "test.user+1", "example.com"},
		{"abc_123-x@sub.mail.example.net", "abc_123-x", "sub.mail.example.net"},
	}
	for _, tc := range valid {
		l, d, ok := SplitAndValidateRecipient(tc.raw)
		if !ok || l != tc.local || d != tc.domain {
			t.Fatalf("SplitAndValidateRecipient(%q) = (%q,%q,%v), want (%q,%q,true)", tc.raw, l, d, ok, tc.local, tc.domain)
		}
	}

	// 拒绝含单引号、尖括号、空格等 XSS / 畸形载荷
	invalid := []string{
		"x');alert(1);//@example.com",
		"<script>@example.com",
		"user name@example.com",
		"no-at-sign",
		"@example.com",
		"user@",
		"user@invalid_domain",
	}
	for _, raw := range invalid {
		if _, _, ok := SplitAndValidateRecipient(raw); ok {
			t.Fatalf("expected %q to be rejected", raw)
		}
	}
}
