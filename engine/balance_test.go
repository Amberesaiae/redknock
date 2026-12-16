package engine

import (
	"os"
	"sort"
	"testing"
)

// Balance probe (Slice C, defects 6/11/12): 200 Daily-Mine seeds,
// days 20800..20999, seed = DaySeed(day, DaySalt), four player policies:
// idle (input 0), autopilot (Autopilot(seed) each tick), never-places
// (Autopilot(seed) % 5, so it moves but never places), and random (a
// per-tick xorshift of seed and tick, uniform over the 10 input symbols:
// the first-time player mashing keys, placing on half its ticks). Knock attribution is
// by flame-owner on the victim's square after the step in which its flames
// fell; a fall with no flame owner is cave/other. Gated behind RK_BALANCE=1
// so the normal suite stays fast; run with:
//
//	RK_BALANCE=1 go test ./engine -run TestBalanceProbe200 -v
func TestBalanceProbe200(t *testing.T) {
	if os.Getenv("RK_BALANCE") != "1" {
		t.Skip("set RK_BALANCE=1 to run the 200-seed balance probe")
	}
	policies := []struct {
		name string
		in   func(g *Game, seed uint32) int
	}{
		{"idle", func(g *Game, seed uint32) int { return 0 }},
		{"autopilot", func(g *Game, seed uint32) int { return g.Autopilot(seed) }},
		{"never-places", func(g *Game, seed uint32) int { return g.Autopilot(seed) % 5 }},
		{"random", func(g *Game, seed uint32) int {
			x := seed + uint32(g.Tick()+1)*0x9E3779B9
			x ^= x << 13
			x ^= x >> 17
			x ^= x << 5
			return int(x % 10)
		}},
	}
	for _, pol := range policies {
		var ends [4]int
		var ticks, scores []int
		maxScore := 0
		// knock[victim][owner+1]: owner -1 is cave/other, 0..3 gnomes.
		var knock [Gnomes][Gnomes + 1]int
		botOuts := 0
		for day := 20800; day < 21000; day++ {
			seed := DaySeed(day, DaySalt)
			g := New(seed)
			for !g.Done() {
				var before [Gnomes]int
				for i := 0; i < Gnomes; i++ {
					before[i] = g.gnomes[i].flames
				}
				g.Step(pol.in(g, seed))
				for i := 0; i < Gnomes; i++ {
					if g.gnomes[i].flames < before[i] {
						owner := int(g.flameOwner[g.gnomes[i].square()])
						if g.flame[g.gnomes[i].square()] == 0 {
							owner = -1
						}
						knock[i][owner+1]++
					}
				}
			}
			ends[g.EndReason()]++
			ticks = append(ticks, g.Tick())
			scores = append(scores, g.Score())
			if g.Score() > maxScore {
				maxScore = g.Score()
			}
			for i := 1; i < Gnomes; i++ {
				if g.gnomes[i].out {
					botOuts++
				}
			}
		}
		sort.Ints(ticks)
		sort.Ints(scores)
		self, cross := 0, 0
		for v := 1; v < Gnomes; v++ {
			self += knock[v][v+1]
			for o := 1; o < Gnomes; o++ {
				if o != v {
					cross += knock[v][o+1]
				}
			}
		}
		t.Logf("policy=%s ends time/out/last=%d/%d/%d medianTick=%d medianScore=%d maxScore=%d botOuts=%d/600",
			pol.name, ends[EndTime], ends[EndOut], ends[EndLastStand],
			ticks[len(ticks)/2], scores[len(scores)/2], maxScore, botOuts)
		t.Logf("policy=%s playerKnocked cave/other=%d byBot1=%d byBot2=%d byBot3=%d self=%d",
			pol.name, knock[0][0], knock[0][2], knock[0][3], knock[0][4], knock[0][1])
		t.Logf("policy=%s botSelfKnocks bot1=%d bot2=%d bot3=%d total=%d crossBotKnocks=%d botKnockedByPlayer=%d botCaveOther=%d",
			pol.name, knock[1][2], knock[2][3], knock[3][4], self, cross,
			knock[1][1]+knock[2][1]+knock[3][1],
			knock[1][0]+knock[2][0]+knock[3][0])
	}
}
