package engine

import "testing"

// The helpers rewritten for gas in December (squareAt, claims, chargeOn,
// nextToBreakable, lineOf) are checked here against the plain forms they
// replaced, on every position and direction and on thousands of game
// states. Testing 7.2.

func squareRef(px, py int, d uint8) int {
	from, to, off := ends(px, py, d)
	if off < Sub/2 {
		return from
	}
	return to
}

func claimsRef(gn *Gnome) (from, to int) {
	f, t, off := ends(gn.px, gn.py, gn.dir)
	if off > Sub/2 {
		return t, t
	}
	return f, t
}

func TestSquareAtAndClaimsMatchEnds(t *testing.T) {
	for px := 0; px <= (W-1)*Sub; px++ {
		for py := 0; py <= (H-1)*Sub; py++ {
			if px%Sub != 0 && py%Sub != 0 {
				continue // things move along one axis at a time
			}
			for d := uint8(DirNone); d <= DirLeft; d++ {
				if got, want := squareAt(px, py, d), squareRef(px, py, d); got != want {
					t.Fatalf("squareAt(%d,%d,%d) = %d, want %d", px, py, d, got, want)
				}
				gn := Gnome{px: px, py: py, dir: d}
				f, to := claims(&gn)
				rf, rto := claimsRef(&gn)
				if f != rf || to != rto {
					t.Fatalf("claims(%d,%d,%d) = %d,%d, want %d,%d", px, py, d, f, to, rf, rto)
				}
			}
		}
	}
}

func chargeOnRef(g *Game, s, skip int) int {
	for c := 0; c < MaxCharges4; c++ {
		ch := &g.charges[c]
		if !ch.live || c == skip {
			continue
		}
		from, to, _ := ends(ch.x, ch.y, ch.slide)
		if from == s || to == s {
			return c
		}
	}
	return -1
}

func nextToBreakableRef(g *Game, s int) bool {
	x := s % W
	return (s >= W && breakable(g.cells[s-W])) ||
		(x < W-1 && breakable(g.cells[s+1])) ||
		(s < Squares-W && breakable(g.cells[s+W])) ||
		(x > 0 && breakable(g.cells[s-1]))
}

func lineOfRef(g *Game, i, reach int, out *[Squares]bool) {
	t := g.rivalTarget(i)
	if t < 0 {
		return
	}
	if kind := g.cells[t]; kind == CellWall || kind == CellPillar || kind == CellFilled {
		return
	}
	x, y := t%W, t/W
	for dy := -3; dy <= 3; dy++ {
		for dx := -3; dx <= 3; dx++ {
			ax, ay := dx, dy
			if ax < 0 {
				ax = -ax
			}
			if ay < 0 {
				ay = -ay
			}
			if ax+ay <= 3 && x+dx >= 0 && x+dx < W {
				if u := t + dy*W + dx; u >= 0 && u < Squares {
					out[u] = true
				}
			}
		}
	}
	g.lineRay(t, -W, y, reach, out)
	g.lineRay(t, 1, W-1-x, reach, out)
	g.lineRay(t, W, H-1-y, reach, out)
	g.lineRay(t, -1, x, reach, out)
}

// TestFastHelpersMatchReference plays real games and, every tick, checks
// the rewritten helpers against the plain ones on every square.
func TestFastHelpersMatchReference(t *testing.T) {
	for seed := uint32(0); seed < 12; seed++ {
		g := New(seed)
		rng := seedState(seed + 77)
		for !g.Done() {
			for s := 0; s < Squares; s++ {
				for _, skip := range []int{-1, 0, 3} {
					if got, want := g.chargeOn(s, skip), chargeOnRef(g, s, skip); got != want {
						t.Fatalf("seed %d tick %d: chargeOn(%d,%d) = %d, want %d", seed, g.tick, s, skip, got, want)
					}
				}
				if got, want := g.nextToBreakable(s), nextToBreakableRef(g, s); got != want {
					t.Fatalf("seed %d tick %d: nextToBreakable(%d) = %v", seed, g.tick, s, got)
				}
			}
			for i := 0; i < Gnomes; i++ {
				for reach := 1; reach <= MaxReach; reach++ {
					var a, b [Squares]bool
					g.lineOf(i, reach, &a)
					lineOfRef(g, i, reach, &b)
					if a != b {
						t.Fatalf("seed %d tick %d: lineOf(%d,%d) differs", seed, g.tick, i, reach)
					}
				}
			}
			in := g.Autopilot(uint32(intn(&rng, 1<<30) + 1))
			if seed%3 == 0 {
				in = intn(&rng, 10)
			}
			g.Step(in)
		}
	}
}
