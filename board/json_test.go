package board

import (
	"encoding/json"
	"testing"
)

func TestDayInfoJSON(t *testing.T) {
	got := DayInfoJSON(20800, 4294967295, 1)
	want := `{"day":20800,"seed":4294967295,"rules":1,"endsAt":1797206400}`
	if got != want {
		t.Fatalf("got %s", got)
	}
}

func TestLeaderboardJSON(t *testing.T) {
	if LeaderboardJSON(nil) != "[]" || LeaderboardJSON(&Day{}) != "[]" {
		t.Fatal("empty")
	}
	var d Day
	d.Insert(Entry{Player: "g1a", Score: 10, Ticks: 600, Hash: 4000000000, Tape: "x"})
	d.Insert(Entry{Player: "g1b", Score: 20, Ticks: 2400, Hash: 7, Tape: "y"})
	got := LeaderboardJSON(&d)
	want := `[{"rank":1,"player":"g1b","score":20,"ticks":2400,"hash":7},{"rank":2,"player":"g1a","score":10,"ticks":600,"hash":4000000000}]`
	if got != want {
		t.Fatalf("got %s", got)
	}
	var rows []map[string]any
	if err := json.Unmarshal([]byte(got), &rows); err != nil || len(rows) != 2 {
		t.Fatal(err)
	}
}

func TestPlayerJSON(t *testing.T) {
	if PlayerJSON(nil) != `{"best":0,"bestDay":0,"runs":0,"lastDay":0}` {
		t.Fatal("nil")
	}
	p := &Player{Best: 4210, BestDay: 20800, Runs: 7, LastDay: 20801}
	if PlayerJSON(p) != `{"best":4210,"bestDay":20800,"runs":7,"lastDay":20801}` {
		t.Fatal(PlayerJSON(p))
	}
}
