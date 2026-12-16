package engine

import (
	"os"
	"testing"
)

// Bot motion probe (Slice I): 200 idle-player seeds, measuring per bot-tick
// standing with a held direction that cannot start (solid, charge, or a
// square another gnome claims), actual direction reversals and corner cuts
// (perpendicular direction change with no standing tick between), and kicks
// (a charge starting to slide). Gated: RK_PROBE=1 go test ./engine -run
// TestBotMotionProbe200 -v
func TestBotMotionProbe200(t *testing.T) {
	if os.Getenv("RK_PROBE") != "1" {
		t.Skip("set RK_PROBE=1 to run the bot motion probe")
	}
	var alive, standing, unexec, reversals, corners, kicks, games, intentRev, intentChanges int
	for day := 20800; day < 21000; day++ {
		seed := DaySeed(day, DaySalt)
		g := New(seed)
		games++
		var prevDir, prevIntent [Gnomes]uint8
		var prevSlide [MaxCharges4]uint8
		for !g.Done() {
			g.Step(0)
			for i := 1; i < Gnomes; i++ {
				gn := &g.gnomes[i]
				if gn.out {
					prevDir[i] = DirNone
					continue
				}
				alive++
				if gn.dir == DirNone {
					standing++
					if d := g.botIntent[i] % 5; d != DirNone {
						tgt := neighbour(gn.square(), d)
						blocked := tgt < 0 || solid(g.cells[tgt]) || g.chargeOn(tgt, -1) >= 0
						if !blocked {
							for j := 0; j < Gnomes; j++ {
								o := &g.gnomes[j]
								if j == i || o.out {
									continue
								}
								from, to := claims(o)
								if from == tgt || to == tgt {
									blocked = true
								}
							}
						}
						if blocked {
							unexec++
						}
					}
				}
				if prevDir[i] != DirNone && gn.dir != DirNone && gn.dir != prevDir[i] {
					if gn.dir == opposite(prevDir[i]) {
						reversals++
					} else {
						corners++
					}
				}
				prevDir[i] = gn.dir
				if d := g.botIntent[i] % 5; d != DirNone {
					if prevIntent[i] != DirNone && d != prevIntent[i] {
						intentChanges++
						if d == opposite(prevIntent[i]) {
							intentRev++
						}
					}
					prevIntent[i] = d
				}
			}
			for c := 0; c < MaxCharges4; c++ {
				ch := &g.charges[c]
				if ch.live && ch.slide != DirNone && prevSlide[c] == DirNone {
					kicks++
				}
				if ch.live {
					prevSlide[c] = ch.slide
				} else {
					prevSlide[c] = DirNone
				}
			}
		}
	}
	t.Logf("games=%d botTicks=%d standing=%d (%.1f%%) standingUnexecutable=%d (%.1f%% of bot ticks, %.1f%% of standing) reversals=%d (%.1f/bot/game) cornerCuts=%d kicks=%d",
		games, alive, standing, 100*float64(standing)/float64(alive),
		unexec, 100*float64(unexec)/float64(alive), 100*float64(unexec)/float64(standing),
		reversals, float64(reversals)/float64(games*Bots), corners, kicks)
	t.Logf("intentChanges=%d intentReversals=%d (%.1f/bot/game)", intentChanges, intentRev, float64(intentRev)/float64(games*Bots))
}
