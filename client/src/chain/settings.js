// settings.js is the one place the client learns which chain to talk to
// (05-client.md 5.5): testnet and mainnet differ by these lines only.
//
// It ships filled for the Gno.land mainnet deployment of 17 December 2026
// (gnoland-1, docs/deploy-record-20261216.md): live-connected to the
// two-part-save realm at gno.land/r/<deployer>/redknock, so saving a run
// talks to the deployed mainnet realm. The Onyx testnet copy stays live at
// .../redknock/v1 on onyx-1. Offline is still a complete way to play — clear
// the OWNER-FILL values and runs are played, checked by replay and kept
// on this device, with no network call at all. Nothing here invents a
// namespace, an address or an RPC URL: while any required value is empty
// the client reports "not configured" instead of silently aiming at a
// placeholder realm.

export const settings = Object.freeze({
  // ---- OWNER-FILL: the deploy decision (decision 0007) ----
  /** "offline", or a name shown in the UI such as "testnet". */
  network: "mainnet",
  /** JSON-RPC address of a Gno node, e.g. "https://rpc.<network>.gno.land". Empty = offline. */
  rpc: "https://rpc.gno.land:443",
  /** Chain id the wallet must be on, e.g. "test11" or "gnoland1". Empty = offline. */
  chainId: "gnoland-1",
  /**
   * The namespace the deployer controls: a registered name or their g1…
   * address (decision 0007). Empty = not configured. Never guessed.
   */
  namespace: "g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz",
  /**
   * Full realm path, e.g. "gno.land/r/<namespace>/redknock". Leave empty to
   * derive it from `namespace`; set it only if the deployed path differs.
   */
  realmPath: "gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock",
  /**
   * Where this client is served, e.g. "https://<host>/". The realm's Render
   * page carries its own copy (`clientURL` in render.gno); this one is not
   * required for the client itself to read or save.
   */
  clientURL: "https://amberesaiae.github.io/redknock/",

  // ---- Gas and fee (see gno.js estimateSubmit) ----
  /**
   * Fee floor in ugnot per 1,000 gas, used only to estimate and to set the
   * fee offered to the wallet. docs/foundations/04-realm.md 4.9 records a
   * floor of 1, unverified on a live network; the owner raises this if the
   * deployed network charges more. The wallet shows the final fee.
   */
  gasPriceUgnotPer1000Gas: 1,

  // ---- Bounded waits (defects S3-18): every wait ends somewhere useful ----
  /** One RPC read. On timeout the client plays offline / offers retry. */
  rpcTimeoutMs: 8_000,
  /** Adena connect (the player approves in the wallet, so allow thinking time). */
  walletConnectTimeoutMs: 60_000,
  /** Adena sign/send approval. Long, but never forever. */
  walletSignTimeoutMs: 180_000,
  /** A gas simulation, when a simulator is wired in (see gno.js). */
  simulateTimeoutMs: 15_000,
  /** Confirmation poll after a send: attempts x interval, then "unconfirmed". */
  confirmAttempts: 15,
  confirmIntervalMs: 2_000,
});

const PLACEHOLDERS = new Set(["namespace", "NAMESPACE", "<namespace>", "example", "changeme"]);

/** The realm path these settings point at, or "" when not configured. */
export function realmPathOf(s = settings) {
  if (typeof s.realmPath === "string" && s.realmPath.trim() !== "") return s.realmPath.trim();
  // Tolerate the pre-2026-12-15 shape ({ realm }) in tests and old copies,
  // but validateSettings still refuses the shipped placeholder below.
  if (typeof s.realm === "string" && s.realm.trim() !== "") return s.realm.trim();
  if (typeof s.namespace === "string" && s.namespace.trim() !== "") {
    return `gno.land/r/${s.namespace.trim()}/redknock`;
  }
  return "";
}

function isUrl(text, protocols) {
  try {
    return protocols.includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

/**
 * What is wrong with these settings, in owner-facing words. An all-empty
 * owner-fill block is the shipped offline build, not an error: it reports
 * `offline: true` with no problems. A half-filled block reports every
 * missing or placeholder value, so a deploy mistake is named instead of
 * silently using a placeholder namespace.
 * @returns {{online:boolean, offline:boolean, problems:string[], realmPath:string}}
 */
export function validateSettings(s = settings) {
  const realmPath = realmPathOf(s);
  const filled = [s.rpc, s.chainId, s.namespace, s.realmPath, s.realm]
    .some((v) => typeof v === "string" && v.trim() !== "");
  const problems = [];
  if (!filled) return { online: false, offline: true, problems, realmPath: "" };

  if (!s.rpc) problems.push("rpc is not configured");
  else if (!isUrl(s.rpc, ["https:", "http:"])) problems.push("rpc is not a valid http(s) URL");
  if (!s.chainId) problems.push("chainId is not configured");
  // A versioned realm (testnet v1, deployed beside the v0 realm whose path
  // can never republish) sits at .../redknock/v<N>; the bare path is v0.
  const segment = realmPath.match(/^gno\.land\/r\/([^/]+)\/redknock(?:\/v\d+)?$/)?.[1];
  if (!realmPath) problems.push("namespace/realmPath is not configured");
  else if (!segment) problems.push(`realmPath "${realmPath}" is not of the form gno.land/r/<namespace>/redknock[/v<N>]`);
  else if (PLACEHOLDERS.has(segment)) problems.push(`namespace "${segment}" is a placeholder, not a deployed namespace`);
  if (s.namespace && segment && s.namespace.trim() !== segment) {
    problems.push(`namespace "${s.namespace}" does not match realmPath "${realmPath}"`);
  }
  if (s.clientURL && !isUrl(s.clientURL, ["https:", "http:"])) {
    problems.push("clientURL is not a valid http(s) URL");
  }
  return { online: problems.length === 0, offline: false, problems, realmPath };
}

/** True when the client may talk to a chain. */
export const online = (s = settings) => validateSettings(s).online;
