// Package avl stands in for gno.land/p/nt/avl/v0 when the realm is checked
// as Go by scripts/realm-go.sh. It keeps the same method set and the same
// meaning (sorted string keys; a callback returning true stops a walk), on a
// sorted slice, which is all a check needs.
package avl

import "sort"

type item struct {
	key   string
	value any
}

// Tree is a sorted map from string to any. The zero value is empty.
type Tree struct{ items []item }

func (t *Tree) find(key string) (int, bool) {
	i := sort.Search(len(t.items), func(i int) bool { return t.items[i].key >= key })
	return i, i < len(t.items) && t.items[i].key == key
}

// Size is the number of keys.
func (t *Tree) Size() int { return len(t.items) }

// Has reports whether key is present.
func (t *Tree) Has(key string) bool { _, ok := t.find(key); return ok }

// Get returns the value at key, or nil.
func (t *Tree) Get(key string) any {
	if i, ok := t.find(key); ok {
		return t.items[i].value
	}
	return nil
}

// Set stores value at key and reports whether the key was already there.
func (t *Tree) Set(key string, value any) bool {
	i, ok := t.find(key)
	if ok {
		t.items[i].value = value
		return true
	}
	t.items = append(t.items, item{})
	copy(t.items[i+1:], t.items[i:])
	t.items[i] = item{key, value}
	return false
}

// Remove deletes key and returns its value.
func (t *Tree) Remove(key string) (any, bool) {
	i, ok := t.find(key)
	if !ok {
		return nil, false
	}
	v := t.items[i].value
	t.items = append(t.items[:i], t.items[i+1:]...)
	return v, true
}

func inRange(k, start, end string) bool {
	return (start == "" || k >= start) && (end == "" || k < end)
}

// Iterate walks keys in [start, end) in order; "" means no bound.
func (t *Tree) Iterate(start, end string, cb func(key string, value any) bool) bool {
	for _, it := range append([]item(nil), t.items...) {
		if inRange(it.key, start, end) && cb(it.key, it.value) {
			return true
		}
	}
	return false
}

// ReverseIterate walks keys in [start, end) from the last.
func (t *Tree) ReverseIterate(start, end string, cb func(key string, value any) bool) bool {
	items := append([]item(nil), t.items...)
	for i := len(items) - 1; i >= 0; i-- {
		if inRange(items[i].key, start, end) && cb(items[i].key, items[i].value) {
			return true
		}
	}
	return false
}
