package handler

import "testing"

func TestUsernamePatternRejectsXSSPayloads(t *testing.T) {
	t.Parallel()

	good := []string{"alice", "user_01", "Team-Alpha", "AB"}
	for _, u := range good {
		if !UsernamePattern.MatchString(u) {
			t.Fatalf("expected valid username %q", u)
		}
	}

	bad := []string{
		"a",
		"a');alert(1);//",
		"<img src=x onerror=alert(1)>",
		"user name",
		`admin"test`,
		"user@example.com",
	}
	for _, u := range bad {
		if UsernamePattern.MatchString(u) {
			t.Fatalf("expected invalid username %q to be rejected", u)
		}
	}
}
