package avl

import "testing"

func TestTree(t *testing.T) {
	var tr Tree
	for _, k := range []string{"c", "a", "b"} {
		tr.Set(k, k+"!")
	}
	if tr.Set("a", "A") != true || tr.Get("a") != "A" || tr.Get("z") != nil || tr.Size() != 3 {
		t.Fatal("set or get")
	}
	var order string
	tr.Iterate("", "", func(k string, _ any) bool { order += k; return false })
	tr.ReverseIterate("", "", func(k string, _ any) bool { order += k; return k == "b" })
	if order != "abccb" {
		t.Fatalf("order %q", order)
	}
	if _, ok := tr.Remove("b"); !ok || tr.Has("b") || tr.Size() != 2 {
		t.Fatal("remove")
	}
}
