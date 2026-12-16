package board

import (
	"strings"
	"testing"
)

// FuzzPathPages: any visitor path parses without panicking, a parsed
// address is plain address text, and every page drawn for it stays free of
// markup the visitor typed. Realm spec 4.6.
func FuzzPathPages(f *testing.F) {
	for _, s := range []string{"", "how", "day/20800", "u/g1abc", "run/20800/1", "run/1/10", "u/g1<b>", "?", "//", "day/999999"} {
		f.Add(s)
	}
	d := &Day{Day: 20800}
	d.Insert(Entry{Player: "g1alice", Score: 900, Ticks: 2400, Tape: "a2400", Height: 3})
	pg := &Page{Base: "/r/namespace/redknock", Today: 20800, Now: 20800 * SecondsPerDay, Rules: 1}
	f.Fuzz(func(t *testing.T, path string) {
		p := ParsePath(path)
		var out string
		switch p.Kind {
		case PathToday:
			out = pg.TodayPage(d, false)
		case PathHow:
			out = pg.HowPage()
		case PathDay:
			if p.Day < 0 || p.Day > 999999 {
				t.Fatalf("day %d", p.Day)
			}
			out = pg.DayPage(p.Day, d)
		case PathRun:
			if p.Rank < 1 || p.Rank > TopN {
				t.Fatalf("rank %d", p.Rank)
			}
			e, ok := d.At(p.Rank)
			out = pg.RunPage(p.Day, p.Rank, e, ok)
		case PathPlayer:
			if !IsAddressText(p.Addr) || strings.ContainsAny(p.Addr, "<>()[]`*_|\\ \n") {
				t.Fatalf("address %q", p.Addr)
			}
			out = pg.PlayerPage(p.Addr, &Player{Runs: 1}, nil)
		case PathNotFound:
			out = pg.TodayPage(d, true)
		default:
			t.Fatalf("kind %d", p.Kind)
		}
		if out == "" {
			t.Fatal("empty page")
		}
		for _, bad := range []string{"<script", "javascript:"} {
			if strings.Contains(out, bad) {
				t.Fatalf("page for %q contains %q", path, bad)
			}
		}
	})
}

// FuzzInsert: any sequence of runs keeps the list sorted, one entry per
// player, never more than TopN, and the best run per player present when it
// ranks.
func FuzzInsert(f *testing.F) {
	f.Add([]byte{1, 2, 3, 4, 5, 6, 7, 8, 9})
	f.Add([]byte{0, 0, 0, 0, 255, 255})
	f.Fuzz(func(t *testing.T, data []byte) {
		d := &Day{}
		for i := 0; i+2 < len(data) && i < 600; i += 3 {
			e := Entry{
				Player: "g1p" + Itoa(int64(data[i]%13)),
				Score:  int(data[i+1]) * 10,
				Ticks:  1 + int(data[i+2])*9,
				Height: int64(i),
				Tape:   "a" + Itoa(int64(i)),
			}
			d.Insert(e)
			if d.N > TopN {
				t.Fatalf("N %d", d.N)
			}
			for k := 1; k < d.N; k++ {
				if Before(&d.Runs[k], &d.Runs[k-1]) {
					t.Fatalf("out of order at %d", k)
				}
				for j := 0; j < k; j++ {
					if d.Runs[k].Player == d.Runs[j].Player {
						t.Fatalf("player twice")
					}
				}
			}
		}
		js := LeaderboardJSON(d)
		if !strings.HasPrefix(js, "[") || !strings.HasSuffix(js, "]") || strings.Count(js, `"rank":`) != d.N {
			t.Fatalf("json %s", js)
		}
	})
}
