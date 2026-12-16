#!/usr/bin/env python3
# Writes the txtar for scripts/tx-gas.sh: our packages as files, then a
# node that saves each run in two parts and the first again in one.
# Usage: tx-gas-txtar.py REPO RUNS
import os, sys, glob
src = sys.argv[1]           # repo worktree
runs = [l.split() for l in open(sys.argv[2]) if l.strip()]   # day score ticks _ tape
out = []
def add(path, text): out.append(f"-- {path} --\n{text if text.endswith(chr(10)) else text+chr(10)}")
for pkg in ("board", "engine"):
    for f in sorted(glob.glob(f"{src}/gno/p/redknock/{pkg}/*.gno")):
        if f.endswith("_test.gno"): continue
        add(f"{pkg}/{os.path.basename(f)}", open(f).read())
    add(f"{pkg}/gnomod.toml", open(f"{src}/gno/p/redknock/{pkg}/gnomod.toml").read())
for f in sorted(glob.glob(f"{src}/gno/r/redknock/*.gno")):
    if f.endswith("_test.gno"): continue
    add(f"redknock/{os.path.basename(f)}", open(f).read())
add("redknock/gnomod.toml", open(f"{src}/gno/r/redknock/gnomod.toml").read())

GW = "2_999_000_000"
FEE = "3000000000ugnot"
def call(fn, *args, user="test1"):
    a = " ".join(f"-args {x}" for x in args)
    return f"gnokey maketx call -pkgpath gno.land/r/namespace/redknock -func {fn} {a} -gas-fee {FEE} -gas-wanted {GW} -max-deposit 100000000ugnot -broadcast -chainid=tendermint_test {user}\nstdout OK!\n"
s = []
s.append("loadpkg gno.land/p/nt/avl/v0")
s.append("loadpkg gno.land/p/namespace/redknock/board/v0 $WORK/board")
s.append("loadpkg gno.land/p/namespace/redknock/engine/v0 $WORK/engine")
s.append("loadpkg gno.land/r/namespace/redknock $WORK/redknock")
s.append("patchpkg 'return day <= today && day >= today-DayGrace' 'return true'")
s.append("gnoland start")
first = True
for day, score, ticks, ns, tape in runs:
    s.append(f"# day {day} ticks {ticks}: part one")
    s.append(call("StartRun", day, tape, score))
    s.append("stdout '\\(-1 int\\)'")
    if first:
        s.append("# the waiting state must survive a node restart")
        s.append("gnoland restart")
        first = False
    s.append(f"# day {day}: part two")
    s.append(call("FinishRun"))
    s.append("stdout '\\(1 int\\)'")
# one transaction for comparison, the first run again from a second account
day, score, ticks, ns, tape = runs[0]
s.append(f"# day {day}: SubmitRun in one transaction from a second account")
s.append(call("SubmitRun", day, tape, score, user="test2"))
print("adduser test2 100000000000000ugnot\n" + "\n".join(s) + "\n" + "".join(out))
