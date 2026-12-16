// Package gnosafe checks that a Go package can be copied to Gno unchanged
// and stays deterministic. It is used by the source tests of engine/ and
// board/, the two packages that scripts/sync-gno.sh copies to gno/p/.
// Rules spec 2.8 and conventions 8.2.
package gnosafe

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
)

// reserved are names Gno gives a meaning of its own (interrealm spec,
// read 13 Dec 2026). The name cur may not be declared anywhere in a realm,
// and the others are builtins, so a pure package avoids all four.
var reserved = map[string]bool{"cur": true, "cross": true, "realm": true, "address": true}

// Check parses every non-test .go file in dir and returns one line per
// broken rule, and the number of files it read.
func Check(dir string) ([]string, int, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, 0, err
	}
	fset := token.NewFileSet()
	var problems []string
	checked := 0
	for _, e := range entries {
		name := e.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(fset, filepath.Join(dir, name), nil, 0)
		if err != nil {
			return nil, checked, err
		}
		checked++
		bad := func(n ast.Node, what string) {
			problems = append(problems, fmt.Sprintf("%s: %s", fset.Position(n.Pos()), what))
		}
		if len(f.Imports) > 0 {
			bad(f.Imports[0], "imports are not allowed")
		}
		for _, d := range f.Decls {
			if gd, ok := d.(*ast.GenDecl); ok && gd.Tok == token.VAR {
				bad(gd, "package-level var")
			}
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.MapType:
				bad(n, "map")
			case *ast.ChanType:
				bad(n, "channel")
			case *ast.GoStmt:
				bad(n, "goroutine")
			case *ast.SelectStmt:
				bad(n, "select")
			case *ast.DeferStmt:
				bad(n, "defer")
			case *ast.Ident:
				switch x.Name {
				case "float32", "float64", "complex64", "complex128", "unsafe", "reflect":
					bad(n, x.Name)
				}
				if reserved[x.Name] {
					bad(n, "name reserved in Gno: "+x.Name)
				}
			case *ast.BasicLit:
				if x.Kind == token.FLOAT || x.Kind == token.IMAG {
					bad(n, "float literal")
				}
			}
			return true
		})
	}
	return problems, checked, nil
}
