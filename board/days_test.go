package board

import (
	"encoding/json"
	"math"
	"testing"
)

func TestDays(t *testing.T) {
	if DayOf(0) != 0 || DayOf(86399) != 0 || DayOf(86400) != 1 || DayOf(-5) != 0 {
		t.Fatal("DayOf")
	}
	if DayOf(1797120000) != 20800 || EndsAt(20800) != 1797206400 {
		t.Fatal("day 20800")
	}
	// Realm spec 4.4 and testing 7.6: today and yesterday only.
	for day, want := range map[int]bool{20800: true, 20799: true, 20798: false, 20801: false} {
		if Open(day, 20800) != want {
			t.Errorf("Open(%d)", day)
		}
	}
	if !Kept(20794, 20800) || Kept(20793, 20800) {
		t.Fatal("Kept should keep exactly KeepDays days")
	}
}

func TestDayKey(t *testing.T) {
	for _, d := range []int{0, 7, 20800, 999999} {
		k := DayKey(d)
		if len(k) != 6 || KeyDay(k) != d {
			t.Errorf("%d -> %q -> %d", d, k, KeyDay(k))
		}
	}
	if DayKey(20799) >= DayKey(20800) || DayKey(-3) != "000000" {
		t.Fatal("keys must sort in day order")
	}
	for _, k := range []string{"", "20800", "02080a", "0208000"} {
		if KeyDay(k) != -1 {
			t.Errorf("%q should not parse", k)
		}
	}
}

func TestItoa(t *testing.T) {
	for _, n := range []int64{0, 1, -1, 42, 20800, math.MaxInt64, math.MinInt64} {
		var want string
		b, _ := json.Marshal(n)
		want = string(b)
		if got := Itoa(n); got != want {
			t.Errorf("%d: got %s", n, got)
		}
	}
}

func TestQuoteIsValidJSON(t *testing.T) {
	for _, s := range []string{"", "g1abc", `a"b\c`, "tab\tnew\nline\x00\x7f", "ünïcode"} {
		var back string
		if err := json.Unmarshal([]byte(quote(s)), &back); err != nil || back != s {
			t.Errorf("%q: %v %q", s, err, back)
		}
	}
}

func TestIsAddressText(t *testing.T) {
	good := []string{"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5", "abc"}
	bad := []string{"", "ab", "G1ABC", "g1 abc", "g1abc)", "g1<b>", "g1abc/x"}
	for _, s := range good {
		if !IsAddressText(s) {
			t.Errorf("%q should pass", s)
		}
	}
	for _, s := range bad {
		if IsAddressText(s) {
			t.Errorf("%q should fail", s)
		}
	}
}
