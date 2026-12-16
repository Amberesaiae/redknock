// PKGPATH: gno.land/r/test/redknockrelay
package redknockrelay

import "gno.land/r/namespace/redknock"

// Another realm may not submit for a player: the caller must be a user
// account signing its own transaction. Realm spec 4.10.
func main(cur realm) {
	redknock.SubmitRun(cross(cur), redknock.Today(), "a", 0)
}

// Error:
// redknock: submit from a user account
