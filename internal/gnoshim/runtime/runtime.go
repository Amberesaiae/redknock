// Package runtime stands in for Gno's "chain/runtime" when the realm is
// checked as Go by scripts/realm-go.sh.
package runtime

// Height is what ChainHeight returns.
var Height int64 = 1

// ChainHeight is the block height. In Gno it comes from the block.
func ChainHeight() int64 { return Height }
