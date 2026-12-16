package engine

import (
	"testing"

	"github.com/amberesaiae/red-knock/internal/gnosafe"
)

// Rules spec 2.8: the engine's own source imports nothing and uses no maps,
// floats, goroutines, channels, select, defer, package-level variables,
// unsafe, reflection or names Gno reserves. This keeps Go, WebAssembly and
// Gno in step.
func TestSourceFollowsDeterminismRules(t *testing.T) {
	problems, checked, err := gnosafe.Check(".")
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range problems {
		t.Error(p)
	}
	if checked < 8 {
		t.Fatalf("only %d engine files checked", checked)
	}
}
