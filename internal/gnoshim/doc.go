// Package gnoshim holds Go stand-ins for the few Gno libraries the realm
// imports (chain, chain/runtime, avl), so scripts/realm-go.sh can type-check
// and run the realm's unit tests as Go. They are not Gno: a pass here does
// not replace gno test (testing 7.7).
package gnoshim
