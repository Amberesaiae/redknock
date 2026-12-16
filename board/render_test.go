package board

import (
	"strings"
	"testing"
)

func TestParsePath(t *testing.T) {
	cases := []struct {
		in   string
		want Path
	}{
		{"", Path{Kind: PathToday}},
		{"?x=1", Path{Kind: PathToday}},
		{"home", Path{Kind: PathToday}},
		{"how", Path{Kind: PathHow}},
		{"day/20800", Path{Kind: PathDay, Day: 20800}},
		{"day/", Path{Kind: PathNotFound}},
		{"day/-1", Path{Kind: PathNotFound}},
		{"day/1234567", Path{Kind: PathNotFound}},
		{"u/g1abc", Path{Kind: PathPlayer, Addr: "g1abc"}},
		{"u/g1<script>", Path{Kind: PathNotFound}},
		{"run/20800/1", Path{Kind: PathRun, Day: 20800, Rank: 1}},
		{"run/20800/10", Path{Kind: PathRun, Day: 20800, Rank: 10}},
		{"run/20800/0", Path{Kind: PathNotFound}},
		{"run/20800/11", Path{Kind: PathNotFound}},
		{"run/20800", Path{Kind: PathNotFound}},
		{"a/b/c/d/e", Path{Kind: PathNotFound}},
		{"HOW", Path{Kind: PathNotFound}},
	}
	for _, c := range cases {
		if got := ParsePath(c.in); got != c.want {
			t.Errorf("%q: got %+v", c.in, got)
		}
	}
}

func FuzzParsePath(f *testing.F) {
	for _, s := range []string{"", "how", "day/1", "u/g1a", "run/1/2", "////", "?"} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) {
		p := ParsePath(s)
		if p.Kind == PathPlayer && !IsAddressText(p.Addr) {
			t.Fatalf("%q gave address %q", s, p.Addr)
		}
		if p.Kind == PathRun && (p.Rank < 1 || p.Rank > TopN) {
			t.Fatalf("%q gave rank %d", s, p.Rank)
		}
	})
}

func testPage() *Page {
	return &Page{Base: "/r/namespace/redknock", Today: 20800, Now: 1797120000 + 3600, Rules: 1}
}

func sampleDay() *Day {
	d := &Day{Day: 20800}
	d.Insert(Entry{Player: "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5", Score: 4210, Ticks: 2340, Rules: 1, Height: 9, Tape: "a5b3"})
	return d
}

func TestTodayPage(t *testing.T) {
	pg := testPage()
	out := pg.TodayPage(sampleDay(), false)
	for _, want := range []string{"# Redknock", "**Day 20800**", "closes in 23h 0m", "rules v1",
		"[1](/r/namespace/redknock:run/20800/1)", "[g1jg8mtu…sqf5](/r/namespace/redknock:u/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5)",
		"| 4210 | 1:57 |", "not linked yet", "(/r/namespace/redknock:day/20799)"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
	if strings.Contains(out, "not found") {
		t.Error("unexpected not found line")
	}
	pg.ClientURL = "https://example.invalid/play"
	out = pg.TodayPage(nil, true)
	if !strings.Contains(out, "not found") || !strings.Contains(out, "No runs yet") || !strings.Contains(out, "(https://example.invalid/play)") {
		t.Errorf("got:\n%s", out)
	}
}

func TestDayPage(t *testing.T) {
	pg := testPage()
	if out := pg.DayPage(20801, nil); !strings.Contains(out, "has not started") {
		t.Error(out)
	}
	if out := pg.DayPage(20700, nil); !strings.Contains(out, "has gone") {
		t.Error(out)
	}
	out := pg.DayPage(20800, sampleDay())
	if !strings.Contains(out, "| 4210 |") || !strings.Contains(out, "Day before") || strings.Contains(out, "Day after") {
		t.Error(out)
	}
	if out := pg.DayPage(20794, nil); strings.Contains(out, "Day before") || !strings.Contains(out, "Day after") {
		t.Error(out)
	}
}

func TestPlayerPage(t *testing.T) {
	pg := testPage()
	if out := pg.PlayerPage("g1abc", nil, nil); !strings.Contains(out, "No runs") {
		t.Error(out)
	}
	p := &Player{Best: 4210, BestDay: 20800, Runs: 3}
	out := pg.PlayerPage("g1abc", p, []DayRank{{Day: 20800, Rank: 1, Score: 4210}})
	for _, want := range []string{"**4210**", "runs saved: 3", "(/r/namespace/redknock:run/20800/1)"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
}

func TestRunPage(t *testing.T) {
	pg := testPage()
	if out := pg.RunPage(20800, 3, Entry{}, false); !strings.Contains(out, "No run is stored") {
		t.Error(out)
	}
	e := sampleDay().Runs[0]
	e.Tape = strings.Repeat("a", 130)
	out := pg.RunPage(20800, 1, e, true)
	if !strings.Contains(out, "| Score | 4210 |") || strings.Count(out, "\n"+strings.Repeat("a", 64)+"\n") != 1 || !strings.Contains(out, "\naa\n```") {
		t.Error(out)
	}
}

func TestHowPageNamesTheRules(t *testing.T) {
	out := testPage().HowPage()
	for _, want := range []string{"knock charges", "three flames", "satchel", "horn", "boots", "replays the tape", "top 10", "7 days"} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q", want)
		}
	}
}

func TestClock(t *testing.T) {
	for s, want := range map[int64]string{-5: "0m 0s", 0: "0m 0s", 59: "0m 59s", 3599: "59m 59s", 3600: "1h 0m", 86399: "23h 59m"} {
		if got := clock(s); got != want {
			t.Errorf("%d: %s", s, got)
		}
	}
	if runTime(2400) != "2:00" || runTime(19) != "0:00" || runTime(1180) != "0:59" {
		t.Error("runTime")
	}
}
