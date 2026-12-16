#!/usr/bin/env bash
# prepare-deploy.sh writes a deploy copy: gno/ plus the client's chain
# settings, with the chosen namespace, client URL, RPC and chain id
# written in. The committed sources keep the "namespace" token and empty
# owner-fill values (decision 0007); only the copy is rewritten.
#
# It deploys nothing, creates no key and touches no network. Deploying
# from the copy is Esaiae's step: docs/deploy-runbook.md.
#
# Usage:
#   scripts/prepare-deploy.sh OUT \
#     --namespace <NAMESPACE> --client-url <CLIENT_URL> \
#     --rpc <RPC> --chain-id <CHAIN_ID> [--network <name>] [--version v<N>]
#
# --version v1 writes versioned paths (engine/v1, board/v1, realm
# .../redknock/v1) for a redeploy beside an already-published v0, whose
# paths can never republish. Default: the v0 paths.
#
# OUT must not exist yet and must be outside this tree. Placeholder
# values (namespace, example, changeme, <...>, empty) are refused.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=${1:?usage: scripts/prepare-deploy.sh OUT --namespace NS --client-url URL --rpc URL --chain-id ID [--network NAME]}
shift
NAMESPACE="" CLIENT_URL="" RPC="" CHAIN_ID="" NETWORK="" VERSION=""
while [ $# -gt 0 ]; do
  case "$1" in
    --namespace) NAMESPACE=${2:?--namespace needs a value}; shift 2 ;;
    --client-url) CLIENT_URL=${2:?--client-url needs a value}; shift 2 ;;
    --rpc) RPC=${2:?--rpc needs a value}; shift 2 ;;
    --chain-id) CHAIN_ID=${2:?--chain-id needs a value}; shift 2 ;;
    --network) NETWORK=${2:?--network needs a value}; shift 2 ;;
    --version) VERSION=${2:?--version needs a value}; shift 2 ;;
    *) echo "prepare-deploy: unknown argument $1" >&2; exit 1 ;;
  esac
done
[ -n "$NETWORK" ] || NETWORK="$CHAIN_ID"
case "$VERSION" in
  ""|v[0-9]|v[0-9][0-9]) ;;
  *) echo "prepare-deploy: --version '$VERSION' is not of the form v<N>" >&2; exit 1 ;;
esac

refuse() { echo "prepare-deploy: refusing placeholder: $1" >&2; exit 1; }
[ -n "$NAMESPACE" ] || refuse "--namespace is empty"
case "$NAMESPACE" in
  namespace|NAMESPACE|example|changeme|placeholder|*"<"*|*">"*|*/*|*" "*)
    refuse "namespace '$NAMESPACE'" ;;
esac
# Gno package paths are lowercase (decision 0007); a registered name or a
# g1... address both fit this shape.
case "$NAMESPACE" in
  *[!a-z0-9_-]*) refuse "namespace '$NAMESPACE' (lowercase letters, digits, - and _ only)" ;;
esac
for pair in "client-url:$CLIENT_URL" "rpc:$RPC"; do
  name=${pair%%:*} value=${pair#*:}
  [ -n "$value" ] || refuse "--$name is empty"
  case "$value" in
    https://*|http://*) ;;
    *) refuse "--$name '$value' is not an http(s) URL" ;;
  esac
  case "$value" in
    *example*|*changeme*|*placeholder*|*"<"*|*">"*) refuse "--$name '$value'" ;;
  esac
done
[ -n "$CHAIN_ID" ] || refuse "--chain-id is empty"
case "$CHAIN_ID" in
  *"<"*|*">"*|*" "*|example|changeme) refuse "chain-id '$CHAIN_ID'" ;;
esac
command -v python3 >/dev/null || { echo "prepare-deploy: python3 not found" >&2; exit 1; }

if [ -e "$OUT" ]; then
  echo "prepare-deploy: $OUT already exists; give a new directory" >&2
  exit 1
fi
case "$OUT" in
  /*) ;;
  *) OUT="$PWD/$OUT" ;;
esac
case "$OUT/" in
  "$PWD"/*)
    echo "prepare-deploy: OUT must be outside this tree (give a sibling or /tmp path)" >&2
    exit 1
    ;;
esac

mkdir -p "$OUT/client/src/chain"
cp -a gno "$OUT/gno"
cp -a client/src/chain/settings.js "$OUT/client/src/chain/settings.js"

NAMESPACE="$NAMESPACE" CLIENT_URL="$CLIENT_URL" RPC="$RPC" \
CHAIN_ID="$CHAIN_ID" NETWORK="$NETWORK" VERSION="$VERSION" OUT="$OUT" python3 - <<'PY'
import os, pathlib, re, sys

out = pathlib.Path(os.environ["OUT"])
ns = os.environ["NAMESPACE"]
client_url = os.environ["CLIENT_URL"]

changed = []
for path in sorted(out.rglob("*")):
    if not path.is_file() or path.suffix not in (".gno", ".toml", ".js", ".md"):
        continue
    text = path.read_text()
    new = text
    new = new.replace("gno.land/p/namespace/redknock", f"gno.land/p/{ns}/redknock")
    new = new.replace("gno.land/r/namespace/redknock", f"gno.land/r/{ns}/redknock")
    new = new.replace('"/r/namespace/redknock"', f'"/r/{ns}/redknock"')
    version = os.environ.get("VERSION", "")
    if version and version != "v0":
        new = new.replace(f"gno.land/p/{ns}/redknock/engine/v0", f"gno.land/p/{ns}/redknock/engine/{version}")
        new = new.replace(f"gno.land/p/{ns}/redknock/board/v0", f"gno.land/p/{ns}/redknock/board/{version}")
        new = new.replace(f'gno.land/r/{ns}/redknock"', f'gno.land/r/{ns}/redknock/{version}"')
        new = new.replace(f'"/r/{ns}/redknock"', f'"/r/{ns}/redknock/{version}"')
    if path.name == "render.gno" and path.parent.name == "redknock":
        new, n = re.subn(r'const clientURL = ""',
                         f'const clientURL = "{client_url}"', new)
        if n != 1:
            sys.exit(f"prepare-deploy: clientURL line not found in {path}")
    if new != text:
        path.write_text(new)
        changed.append(str(path.relative_to(out)))

# Client settings: fill the owner-fill block, leave the rest untouched.
settings = out / "client/src/chain/settings.js"
text = settings.read_text()
fills = {
    "network": os.environ["NETWORK"],
    "rpc": os.environ["RPC"],
    "chainId": os.environ["CHAIN_ID"],
    "namespace": ns,
    "clientURL": client_url,
}
version = os.environ.get("VERSION", "")
# Always fill realmPath: the shipped settings may point at a versioned
# testnet realm, and a mainnet copy must not inherit it.
fills["realmPath"] = f"gno.land/r/{ns}/redknock" + (f"/{version}" if version and version != "v0" else "")
for key, value in fills.items():
    text, n = re.subn(rf'(?m)^(\s*{key}: )"[^"]*"', rf'\g<1>"{value}"', text, count=1)
    if n != 1:
        sys.exit(f"prepare-deploy: settings field {key} not found")
settings.write_text(text)
changed.append("client/src/chain/settings.js")

# Nothing placeholder may survive in the deployable sources.
leftovers = []
for path in sorted(out.rglob("*")):
    if path.is_file() and path.suffix in (".gno", ".toml"):
        if "namespace/redknock" in path.read_text():
            leftovers.append(str(path.relative_to(out)))
if leftovers:
    sys.exit("prepare-deploy: namespace token remains in " + ", ".join(leftovers))

print(f"prepare-deploy: namespace {ns}")
version = os.environ.get("VERSION", "") or "v0"
realm = f"gno.land/r/{ns}/redknock" + ("" if version == "v0" else f"/{version}")
print(f"prepare-deploy: realm     {realm}")
print(f"prepare-deploy: packages  gno.land/p/{ns}/redknock/engine/{version}, gno.land/p/{ns}/redknock/board/{version}")
print(f"prepare-deploy: client    {client_url}")
print(f"prepare-deploy: rpc       {os.environ['RPC']} (chain {os.environ['CHAIN_ID']})")
print(f"prepare-deploy: {len(changed)} files rewritten in the copy:")
for name in changed:
    print(f"  {name}")
PY

# Prove the copied settings validate as online, when Node is present.
if command -v node >/dev/null; then
  node --input-type=module -e "
    import { validateSettings, settings } from '$OUT/client/src/chain/settings.js';
    const v = validateSettings(settings);
    if (!v.online) { console.error('prepare-deploy: settings do not validate:', v.problems.join('; ')); process.exit(1); }
    console.log('prepare-deploy: client settings validate online, realm ' + v.realmPath);
  "
fi
echo "prepare-deploy: wrote deploy copy to $OUT (nothing deployed; see docs/deploy-runbook.md)"
