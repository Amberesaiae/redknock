package engine

// blank returns a game with an open interior (pillars kept), gnomes on their
// spawns and no breakables, so a test can lay out exactly what it needs.
func blank() *Game {
	g := New(1)
	for s := 0; s < Squares; s++ {
		if g.cells[s] != CellWall && g.cells[s] != CellPillar {
			g.cells[s] = CellFloor
		}
		g.kit[s] = KitNone
	}
	g.countBreakNear()
	return g
}

func sq(x, y int) int { return y*W + x }

// put moves gnome i onto the centre of square s.
func (g *Game) put(i, s int) {
	g.gnomes[i].px, g.gnomes[i].py, g.gnomes[i].dir = (s%W)*Sub, (s/W)*Sub, DirNone
}

// park moves the bots to far squares so they block nothing. Bots stay in the
// game so the run does not end as a last stand.
func (g *Game) park() {
	g.put(1, sq(11, 1))
	g.put(2, sq(1, 9))
	g.put(3, sq(11, 9))
}

// sym builds an input symbol from a direction and a place wish.
func sym(d uint8, place bool) int {
	if place {
		return int(d) + 5
	}
	return int(d)
}

// only returns inputs where gnome i has v and the rest stand still.
func only(i, v int) *[Gnomes]int {
	var in [Gnomes]int
	in[i] = v
	return &in
}

// addCharge places a charge for owner on square s with the given fuse.
func (g *Game) addCharge(owner, s, fuse, reach int) int {
	for c := 0; c < MaxCharges4; c++ {
		if !g.charges[c].live {
			g.charges[c] = Charge{live: true, x: (s % W) * Sub, y: (s / W) * Sub,
				fuse: fuse, owner: owner, reach: reach, placed: g.tick, id: g.nextID}
			g.nextID++
			g.armed++
			return c
		}
	}
	panic("no free charge slot")
}
