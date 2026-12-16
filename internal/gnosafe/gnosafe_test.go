package gnosafe

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckFindsEachRule(t *testing.T) {
	dir := t.TempDir()
	src := `package x

import "strings"

var v = 1

func f(cur int) float64 {
	m := map[int]int{}
	_ = m
	defer func() {}()
	go func() {}()
	return 1.5
}
`
	if err := os.WriteFile(filepath.Join(dir, "x.go"), []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	// Test files are not checked.
	if err := os.WriteFile(filepath.Join(dir, "x_test.go"), []byte("package x\nvar w = map[int]int{}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	problems, n, err := Check(dir)
	if err != nil || n != 1 {
		t.Fatalf("n %d err %v", n, err)
	}
	all := strings.Join(problems, "\n")
	for _, want := range []string{"imports", "package-level var", "map", "defer", "goroutine", "float64", "float literal", "reserved in Gno: cur"} {
		if !strings.Contains(all, want) {
			t.Errorf("missing %q in:\n%s", want, all)
		}
	}
}
