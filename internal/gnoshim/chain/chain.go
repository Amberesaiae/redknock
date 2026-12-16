// Package chain stands in for Gno's "chain" standard library when the realm
// is checked as Go by scripts/realm-go.sh. Only what the realm uses.
package chain

// Event is one emitted event, kept so Go tests could look at it.
type Event struct {
	Type  string
	Attrs []string
}

// Events lists every event emitted since the program started.
var Events []Event

// Emit records an event. In Gno it goes into the transaction result.
func Emit(typ string, attrs ...string) {
	if len(attrs)%2 != 0 {
		panic("chain.Emit: odd number of attributes")
	}
	Events = append(Events, Event{Type: typ, Attrs: attrs})
}
