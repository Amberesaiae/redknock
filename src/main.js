// main.js wires the client together (05-client.md 5.2): it loads the rules
// and the design tokens, builds the stage, and runs one mode at a time.
//
//   attract   the autopilot plays today's cave behind the title card
//   day       today's run: same cave for everyone, recorded, savable
//   practice  a random cave: recorded and checked, never saved
//   watch     the autopilot plays today's cave, full screen
//   replay    your last run, played back from its own inputs
//   ghost     a saved run read from the realm, played back
//
// Every tick: read one input symbol, step the rules, take a snapshot, and let
// the views react to what changed. Nothing here decides anything the rules
// decide; the screen only shows it.

import { loadRules } from "./sim/rules.js";
import { Tape, decodeTape, keepPending, loadPending, clearPending, pendingStatus } from "./sim/tape.js";
import { diff } from "./sim/events.js";
import { gnome as readGnome, charge as readCharge, header, End } from "./sim/snapshot.js";
import { Loop } from "./loop/loop.js";
import { Keys } from "./input/keys.js";
import { Chain, OfflineError, UnconfirmedError } from "./chain/gno.js";
import { withTimeout } from "./timeout.js";
import { settings as chainSettings } from "./chain/settings.js";
import { Stage } from "./render/scene.js";
import { Board } from "./render/board.js";
import { Gnomes } from "./render/gnomes.js";
import { renderIcons, renderPortraits } from "./render/thumbs.js";
import { Effects } from "./render/fx.js";
import { CAST, lineUp } from "./render/cast.js";
import { Sound } from "./audio/audio.js";
import { Screens, Hud, Banner, castPicker, countUp, fillBoard, touchPad } from "./ui/screens.js";
import * as prefs from "./ui/prefs.js";

const TOKENS = new URL("../design/tokens.json", import.meta.url);
const MODELS = new URL(document.querySelector('meta[name="redknock-models"]')?.content ?? "../assets/gnomes/", document.baseURI);
const DAY_SECONDS = 86400;
const store = safeStorage();
const doc = document;
const $ = (id) => doc.getElementById(id);

const PLAYING = new Set(["day", "practice", "watch", "replay", "ghost"]);
// ?look=frostShaft shows a zone's look on any run, for screenshots and the
// demo video. Looks only: the rules and the score never see it.
const LOOK = new URLSearchParams(location.search).get("look");
const MODE_LABEL = { attract: "Autopilot", day: "Today", practice: "Practice", watch: "Autopilot", replay: "Your run", ghost: "Saved run" };

boot().catch((err) => {
  console.error(err);
  failed(err);
});

async function boot() {
  const say = (t, pct) => {
    $("loading-text").textContent = t;
    if (pct !== undefined) {
      $("loading-bar").style.width = `${pct}%`;
      $("loading-bar").parentElement.setAttribute("aria-valuenow", String(pct));
    }
  };
  say("Reading the rules…", 20);
  const [rules, tokens] = await Promise.all([
    loadRules(),
    withTimeout(() => fetch(TOKENS).then((r) => r.json()), 15000, "The design tokens"),
  ]);
  applyCssTokens(tokens);
  const L = rules.L;

  say("Lighting the lanterns…", 55);
  let stage;
  try {
    stage = new Stage($("view"), L, tokens);
  } catch (e) {
    throw new Error("Red Knock draws with WebGL, and this browser could not start it.", { cause: e });
  }
  const board = new Board(stage, rules);
  const fx = new Effects(stage, L);
  const sound = new Sound();
  const keys = new Keys();
  const chain = new Chain();
  const screens = new Screens(doc);
  const hud = new Hud(doc, L.tps);
  const banner = new Banner(doc);
  const pad = touchPad(doc, keys);
  const tape = new Tape(L.runTicks);

  const castIds = CAST.map((c) => c.id);
  const reduceMotionDefault = matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const settings = prefs.loadSettings(store, prefs.defaultSettings({ reduceMotion: reduceMotionDefault }), castIds);

  /** Everything about the run on screen. */
  const S = {
    mode: "attract",
    day: 0,
    daySeed: 0,
    seed: 0,
    salt: 1,
    cur: rules.newSnapshot(),
    prev: rules.newSnapshot(),
    replay: null, // Uint8Array of symbols for replay and ghost
    ghostRank: 0,
    lastRun: null, // {mode, seed, bytes} of the player's last finished run
    endTimer: 0,
    lastDraw: -1,
    lastRender: -1, // ms of the last drawn frame (render-loop region, S3-21)
    forceDraw: true,
    lineUpFor: "",
    gnomes: null,
    pitches: [1, 1, 1, 1],
    caveBanner: false,
  };

  // ---- settings ----
  function applySettings() {
    sound.setVolume(settings.volume);
    sound.setMuted(settings.muted);
    fx.setReducedMotion(settings.reduceMotion);
    stage.setQuality(settings.quality);
    S.forceDraw = true;
  }
  function bindSettings() {
    const vol = $("set-volume");
    const mute = $("set-mute");
    const motion = $("set-motion");
    const quality = $("set-quality");
    vol.value = String(settings.volume);
    mute.checked = settings.muted;
    motion.checked = settings.reduceMotion;
    quality.value = settings.quality;
    // The slider's track fills up to the thumb in emberstone gold.
    const fill = () => vol.style.setProperty("--fill", `${Math.round(Number(vol.value) * 100)}%`);
    fill();
    const save = () => {
      fill();
      settings.volume = Number(vol.value);
      settings.muted = mute.checked;
      settings.reduceMotion = motion.checked;
      settings.quality = quality.value === "low" ? "low" : "high";
      prefs.saveSettings(store, settings);
      applySettings();
    };
    for (const el of [vol, mute, motion, quality]) el.addEventListener("input", save);
    quality.addEventListener("change", save);
  }

  // ---- the day ----
  async function learnDay() {
    S.day = Math.floor(Date.now() / 1000 / DAY_SECONDS);
    S.daySeed = rules.daySeed(S.day);
    if (!chain.online) return;
    try {
      const info = await withTimeout(() => chain.dayInfo(), 10000, "The realm");
      if (info.rules !== rules.version) {
        console.warn(`[redknock] the realm plays rules v${info.rules}; this page has v${rules.version}`);
      }
      S.day = info.day;
      S.daySeed = info.seed >>> 0;
      S.connected = true;
    } catch (e) {
      S.connected = false;
      console.warn("[redknock] could not read the day from the realm; using this device's clock", e);
    }
  }

  function themeFor(seed) {
    const name = LOOK && tokens.themes[LOOK] ? LOOK : (tokens.zoneThemes[rules.zone(seed)] ?? "lanternGalleries");
    const th = tokens.themes[name];
    stage.applyTheme(name);
    board.setTheme(th);
    fx.setTheme(th, tokens);
    return th;
  }

  function castFor() {
    if (S.lineUpFor === settings.pick && S.gnomes) return;
    S.gnomes?.dispose();
    const line = lineUp(settings.pick);
    S.gnomes = new Gnomes(stage, L, line, MODELS);
    S.pitches = line.map((w) => w.voice);
    S.lineUpFor = settings.pick;
  }

  // ---- starting and ending runs ----
  /**
   * @param {"attract"|"day"|"practice"|"watch"|"replay"|"ghost"} mode
   * @param {{seed?:number, bytes?:Uint8Array, rank?:number}} [o]
   */
  function startRun(mode, o = {}) {
    clearTimeout(S.endTimer);
    S.mode = mode;
    S.seed = (o.seed ?? (mode === "practice" ? randomSeed() : S.daySeed)) >>> 0;
    S.replay = o.bytes ?? null;
    S.ghostRank = o.rank ?? 0;
    S.salt = (S.salt * 1103515245 + 12345) >>> 0;
    S.caveBanner = false;
    rules.newRun(S.seed);
    rules.snapshot(S.cur);
    S.prev.set(S.cur);
    tape.reset();
    keys.clear();
    board.reset();
    castFor();
    const th = themeFor(S.seed);
    hud.reset();
    hud.label(mode === "ghost" ? `Rank ${S.ghostRank}` : MODE_LABEL[mode], th.name);
    banner.clear();
    const playing = PLAYING.has(mode);
    hud.show(playing);
    pad.show(mode === "day" || mode === "practice");
    if (playing) {
      screens.only(null);
      doc.activeElement?.blur?.(); // a hidden button must not take Space
      banner.say(
        mode === "day" ? th.name
        : mode === "practice" ? "Practice cave"
        : mode === "watch" ? "The autopilot"
        : mode === "ghost" ? `Rank ${S.ghostRank}, played back`
        : "Your run, played back",
        { ms: 1300 },
      );
    }
    loop.speed = 1;
    S.forceDraw = true;
    loop.play();
  }

  /** One rules tick. Returns false when the run is over. */
  function onTick() {
    const tick = rules.tick();
    let sym = 0;
    switch (S.mode) {
      case "day":
      case "practice":
        sym = keys.symbolForTick();
        tape.push(sym);
        break;
      case "attract":
      case "watch":
        sym = rules.autopilot(S.salt);
        break;
      default:
        sym = S.replay && tick < S.replay.length ? S.replay[tick] : 0;
    }
    const going = rules.step(sym);
    const t = S.prev;
    S.prev = S.cur;
    S.cur = t;
    rules.snapshot(S.cur);

    const now = performance.now() / 1000;
    const events = diff(S.prev, S.cur, L, (n) => rules.caveSquare(n));
    fx.react(events);
    S.gnomes.react(events, now);
    if (S.mode !== "attract") {
      sound.react(events, S.pitches);
      fuseWarning();
      if (!S.caveBanner && header(S.cur).tick >= L.caveInStart) {
        S.caveBanner = true;
        banner.say("The Deep wakes!", { warn: true, ms: 2200 });
      }
    }
    if (!going) {
      finish();
      return false;
    }
    return true;
  }

  /** A quick tick for each of the player's charges in its last moments. */
  function fuseWarning() {
    const last = tokens.motion.fuseFastPulseLastTicks;
    for (let c = 0; c < L.maxCharges4; c++) {
      const ch = readCharge(S.cur, L, c);
      if (ch.live && ch.owner === 0 && ch.fuse <= last && ch.fuse % 4 === 0) {
        sound.play("fuse");
        return;
      }
    }
  }

  function finish() {
    const h = header(S.cur);
    const mode = S.mode;
    if (mode === "attract") {
      S.endTimer = setTimeout(() => S.mode === "attract" && startRun("attract"), 2500);
      return;
    }
    hud.show(true);
    pad.show(false);
    const won = h.end !== End.Out;
    sound.play("end", { won });
    banner.say(h.end === End.Out ? "Lantern out!" : h.end === End.LastStand ? "Last Knocker standing!" : "Time!", { warn: !won, ms: 1400 });

    let result;
    let resultKeptYesterday = null;
    if (mode === "day" || mode === "practice") {
      const text = tape.encode(rules);
      const check = rules.replay(S.seed, text);
      const hash = rules.hash();
      const agrees = !check.error && check.score === h.score && check.ticks === h.tick && check.hash >>> 0 === hash;
      console.info(
        `[redknock] rules v${rules.version} ${mode} day ${S.day} seed ${S.seed} ticks ${h.tick} score ${h.score} hash ${hash.toString(16).padStart(8, "0")} replay ${agrees ? "agrees" : "DISAGREES"}`,
      );
      S.lastRun = { mode, seed: S.seed, bytes: tape.bytes.slice(0, tape.length) };
      let before = 0;
      if (mode === "day") {
        before = prefs.recordBest(store, S.day, h.score);
        if (agrees && h.score > 0) {
          const pending = { day: S.day, seed: S.seed, tape: text, score: h.score, ticks: h.tick, hash, rules: rules.version, at: Date.now() };
          // One slot, expiry first (S3-25): a saveable run from yesterday
          // closes tonight, so it is kept ahead of today's; today's better
          // score replaces today's waiting run; a closed or wrong-rules
          // entry never blocks a fresh run.
          const waiting = loadPending(store, { maxTicks: L.runTicks });
          const waitingStatus = waiting ? statusOf(waiting) : null;
          if (!waiting || waitingStatus === "closed" || waitingStatus === "future" || waitingStatus === "wrong-rules" || waitingStatus === "wrong-seed" ||
              (waiting.day === S.day && waiting.score <= h.score)) {
            keepPending(store, pending);
          } else if (waitingStatus === "yesterday") {
            resultKeptYesterday = waiting;
          }
        }
      }
      result = { mode, score: h.score, end: h.end, before, agrees, keptYesterday: resultKeptYesterday };
    } else {
      result = { mode, score: h.score, end: h.end };
    }
    S.endTimer = setTimeout(() => showResults(result), 1500);
  }

  // ---- the pending run (storage region, S3-25) ----
  /** pendingStatus plus the day-seed check only the rules can make. */
  function statusOf(run) {
    const st = pendingStatus(run, { today: S.day, rulesVersion: rules.version });
    if ((st === "today" || st === "yesterday") && run.seed !== rules.daySeed(run.day)) return "wrong-seed";
    return st;
  }
  function pendingProblem(run) {
    switch (statusOf(run)) {
      case "wrong-rules":
        return `That run was played under rules v${run.rules}; this page plays v${rules.version}, so it can't be saved from here. It is kept on this device only.`;
      case "wrong-seed":
        return "That kept run does not match its day's cave, so it can't be saved. Play today's run to keep a fresh one.";
      case "closed":
        return "That run's saving window has closed: the realm accepts a run for today or yesterday only, so it can no longer be saved.";
      case "future":
        return "That kept run is dated in the future, so it can't be saved yet. Check this device's clock.";
      default:
        return null;
    }
  }

  // ---- results ----
  // The estimate the player has been shown, for exactly one pending run.
  // Saving is two steps on purpose: first the cost, then the approval.
  let preparedSave = null;

  function showResults(r) {
    const titles = { [End.Time]: "Time!", [End.Out]: "Lantern out", [End.LastStand]: "Last Knocker standing!" };
    $("res-title").textContent =
      r.mode === "watch" ? "The autopilot's run" : r.mode === "replay" ? "Your run, played back" : r.mode === "ghost" ? `Rank ${S.ghostRank}, played back` : titles[r.end] ?? "Done";
    countUp($("res-score"), r.score, prefs.points);
    const best = $("res-best");
    const check = $("res-check");
    const save = $("res-save");
    const note = $("res-save-note");
    note.hidden = true;
    check.className = "check";
    if (r.mode === "day") {
      best.textContent =
        r.score > r.before && r.before > 0
          ? `A new best for today (it was ${prefs.points(r.before)}).`
          : r.before > 0
            ? `Your best today is ${prefs.points(r.before)}.`
            : r.score > 0
              ? "Your first scored run on today's cave."
              : "No score yet today, so there is no best to keep. Crack some rock!";
    } else if (r.mode === "practice") {
      best.textContent = "Practice caves are random and don't count for the day.";
    } else if (r.mode === "watch") {
      best.textContent = "The autopilot plays today's cave with the bots' own reasoning.";
    } else {
      best.textContent = "Played back input by input from the recorded run.";
    }
    if (r.mode === "day" || r.mode === "practice") {
      check.textContent = r.agrees ? "Checked: replaying your inputs gives the same score." : "This run did not replay to the same score, so it can't be saved.";
      check.classList.add(r.agrees ? "ok" : "bad");
    } else {
      check.textContent = "";
    }
    save.hidden = r.mode !== "day" || !r.agrees || r.score <= 0;
    if (r.keptYesterday && !save.hidden) {
      note.hidden = false;
      note.textContent = `Yesterday's run of ${prefs.points(r.keptYesterday.score)} is still waiting and its saving window closes at midnight UTC tonight, so it is kept first: the save button saves that one. Today's best is recorded on this device.`;
      save.textContent = "Save yesterday's run first";
    }
    save.disabled = false;
    preparedSave = null;
    // Offline build: do not lead with chain-save as the primary action
    // (S3-19). Play again is primary; saving explains itself up front.
    const again = $("res-again");
    if (!save.hidden && !chain.online) {
      if (!r.keptYesterday) save.textContent = "About saving this run";
      save.classList.remove("primary");
      again.classList.add("primary");
      note.hidden = false;
      if (!r.keptYesterday) {
        note.textContent =
          r.before > 0 || r.score > 0
            ? "This build isn't connected to a chain yet, so nothing can be saved from here. Your checked best run from today is kept on this device."
            : "This build isn't connected to a chain yet, so nothing can be saved from here.";
      }
    } else {
      if (!r.keptYesterday) save.textContent = "Save to the chain";
      save.classList.add("primary");
      again.classList.remove("primary");
    }
    $("res-again").textContent = r.mode === "watch" ? "Watch again" : r.mode === "practice" ? "Another practice cave" : "Play again";
    $("res-again").hidden = r.mode === "replay" || r.mode === "ghost";
    $("res-replay").hidden = !S.lastRun || !(r.mode === "day" || r.mode === "practice" || r.mode === "replay");
    screens.only("results");
  }

  async function saveRun(note = $("res-save-note"), save = $("res-save")) {
    note.hidden = false;
    const run = loadPending(store, { maxTicks: L.runTicks });
    if (!chain.online) {
      const yesterday = run && statusOf(run) === "yesterday";
      note.textContent = chain.config.offline
        ? yesterday
          ? "Saving to the chain isn't switched on in this build yet, and yesterday's saving window closes at midnight UTC tonight — so this run can't reach the realm from this build. It stays recorded on this device."
          : "Saving to the chain isn't switched on in this build yet. Your run is checked, and the best one from today is kept on this device so it can be saved once the realm is live."
        : `The chain is not configured in this build (${chain.config.problems.join("; ")}). Your run is kept on this device.`;
      return;
    }
    if (!run) {
      note.textContent = "There is no checked run waiting to be saved on this device.";
      return;
    }
    const problem = pendingProblem(run);
    if (problem) {
      note.textContent = problem;
      return;
    }
    save.disabled = true;
    try {
      if (!preparedSave || preparedSave.estimate.tape !== run.tape || preparedSave.estimate.day !== run.day) {
        // Step 1: connect and price it. No approval pop-up yet.
        note.textContent = "Checking your wallet and pricing the save…";
        preparedSave = await chain.prepareSubmit(run);
        const est = preparedSave.estimate;
        const basis = est.source === "simulated"
          ? "priced from a simulation of this run"
          : "estimated from measured full-run replays; the wallet shows the final fee";
        note.textContent =
          `Saving your run of ${prefs.points(run.score)} replays it on the chain: about ${est.feeText} in gas ` +
          `(${est.gasWanted.toLocaleString("en-US")} gas, ${basis}). A small storage deposit may be added by the chain. ` +
          "Approve in Adena to save, or just play again — the run stays on this device either way.";
        save.textContent = `Approve in Adena (about ${est.feeText})`;
        save.disabled = false;
        return;
      }
      // Step 2: one Adena approval, then wait for the realm itself to
      // show the run. The pending run is cleared only on confirmation.
      note.textContent = "Approve in Adena, then we check the realm recorded it…";
      const r = await chain.submit(run, preparedSave);
      clearPending(store, run); // only this run: a newer kept run survives
      preparedSave = null;
      save.hidden = true;
      note.textContent = r.rank
        ? `Saved: rank ${r.rank} for ${run.day === S.day ? "today" : "yesterday"}. The realm replayed it and agreed.`
        : "Saved. The realm replayed it and agreed.";
      if (save.id === "pending-save") fillTitle();
    } catch (e) {
      save.disabled = false;
      if (e instanceof UnconfirmedError) {
        // Sent or maybe sent, not confirmed: keep the pending run and
        // make the player look before any resend.
        preparedSave = null;
        save.textContent = "Price it again"; // re-prices first; never a blind resend
        note.textContent = e.message;
      } else if (e.code === "adena-missing") {
        note.textContent = `Not saved yet: ${e.message} `;
        const a = document.createElement("a");
        a.href = e.installURL;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "Install Adena";
        note.append(a, document.createTextNode(" — then reload this page and save again."));
      } else {
        note.textContent = e instanceof OfflineError ? e.message : `Not saved: ${e.message}`;
      }
    }
  }

  // ---- title ----
  function toTitle() {
    clearTimeout(S.endTimer);
    const today = Math.floor(Date.now() / 1000 / DAY_SECONDS);
    if (today !== S.day) learnDay().then(fillTitle);
    else fillTitle();
    hud.show(false);
    pad.show(false);
    banner.clear();
    screens.only("title");
    startRun("attract");
  }

  function fillTitle() {
    const th = tokens.themes[tokens.zoneThemes[rules.zone(S.daySeed)]];
    const ends = (S.day + 1) * DAY_SECONDS * 1000 - Date.now();
    const hrs = Math.max(0, Math.floor(ends / 3600000));
    const mins = Math.max(0, Math.floor((ends % 3600000) / 60000));
    $("day-line").textContent = `Today's cave: ${th?.name ?? "the Deep"}. Everyone gets the same one until midnight UTC, in ${hrs} h ${mins} min.`;
    const pending = loadPending(store, { maxTicks: L.runTicks });
    const line = $("pending-line");
    const pendingSave = $("pending-save");
    if (!pending) {
      line.hidden = true;
      pendingSave.hidden = true;
    } else {
      const st = statusOf(pending);
      line.hidden = false;
      if (st === "today" || st === "yesterday") {
        const when = st === "today" ? "today" : "yesterday";
        line.textContent = chain.online
          ? `Your run of ${prefs.points(pending.score)} from ${when} is waiting to be saved${st === "yesterday" ? "; the realm accepts yesterday's run until midnight UTC tonight" : ""}.`
          : `Your best checked run from ${when}, ${prefs.points(pending.score)}, is kept on this device${st === "yesterday" ? "; yesterday's run stays saveable until midnight UTC tonight once saving is switched on" : ""}.`;
        pendingSave.hidden = false;
        pendingSave.disabled = false;
        pendingSave.textContent = chain.online ? `Save ${when === "today" ? "today's" : "yesterday's"} run` : "About saving this run";
      } else {
        line.textContent = pendingProblem(pending);
        pendingSave.hidden = true;
      }
    }
    $("open-board").textContent = chain.online ? "Leaderboard" : "Leaderboard (offline build)";
    $("foot").textContent = chain.online
      ? `Day ${S.day} · ${S.connected ? `connected to ${chainSettings.network}` : `${chainSettings.network} unreachable — using this device's clock`} · Rules v${rules.version} · realm ${chain.realmPath}`
      : chain.config.offline
        ? `Rules v${rules.version} · offline build: runs are played and checked here and kept on this device.`
        : `Rules v${rules.version} · chain not configured (${chain.config.problems.join("; ")}); playing offline.`;
  }

  // ---- leaderboard ----
  async function openBoard() {
    screens.open("board-panel");
    const status = $("board-status");
    const table = $("board-table");
    const bests = prefs.loadBests(store);
    $("local-best").textContent = bests[S.day] ? `Your best today on this device: ${prefs.points(bests[S.day])}.` : "";
    table.hidden = true;
    if (!chain.online) {
      status.textContent = "The leaderboard lives in the Red Knock realm on Gno.land. This build isn't connected to a chain yet, so only your own best on this device shows here.";
      return;
    }
    status.textContent = "Reading today's runs from the realm…";
    try {
      const rows = await chain.leaderboard(S.day);
      if (!rows.length) {
        status.textContent = "No runs saved today yet.";
        return;
      }
      status.textContent = `${rows.length} ${rows.length === 1 ? "run" : "runs"} saved today. The realm replayed every one before it counted.`;
      fillBoard(table.tBodies[0], rows, L.tps, watchGhost);
      table.hidden = false;
    } catch (e) {
      status.textContent = `Couldn't read the leaderboard: ${e.message}`;
    }
  }

  async function watchGhost(rank) {
    const status = $("board-status");
    status.textContent = `Reading rank ${rank}'s inputs…`;
    try {
      const text = await chain.runInputs(S.day, rank);
      const check = rules.replay(S.daySeed, text);
      const bytes = decodeTape(text, L.runTicks);
      if (check.error || !bytes) {
        status.textContent = `Rank ${rank}'s run didn't replay on this page's rules (${check.error ?? "unreadable"}).`;
        return;
      }
      startRun("ghost", { bytes, rank });
    } catch (e) {
      status.textContent = `Couldn't read that run: ${e.message}`;
    }
  }

  // ---- pause ----
  function pause() {
    if (!PLAYING.has(S.mode) || !loop.ticking) return;
    loop.hold();
    S.forceDraw = true; // one last frame, then the paused scene is not redrawn
    keys.clear();
    screens.only("pause");
  }
  function resume() {
    screens.only(null);
    S.forceDraw = true;
    loop.play();
  }

  // ---- drawing ----
  // Render-loop region (S3-21): the full scene is not redrawn when nothing
  // can have changed. Paused draws once and then holds; the attract game
  // behind the title draws at 30 fps (its ticks still run at 20/s, so it
  // stays alive); a finished run behind its results card draws at 15 fps;
  // a hidden tab draws nothing. Play itself always draws every frame.
  function onDraw(alpha, nowMs) {
    if (doc.hidden) return;
    if (screens.top === "pause" && !S.forceDraw) return;
    const interval = S.mode === "attract" ? 1000 / 30 : !loop.ticking ? 1000 / 15 : 0;
    if (!S.forceDraw && interval && S.lastRender >= 0 && nowMs - S.lastRender < interval - 1) return;
    S.forceDraw = false;
    S.lastRender = nowMs;
    const now = nowMs / 1000;
    const dt = S.lastDraw < 0 ? 0 : Math.min(now - S.lastDraw, 0.1);
    S.lastDraw = now;
    board.update(S.prev, S.cur, alpha, now);
    S.gnomes.update(S.prev, S.cur, alpha, dt, now);
    fx.update(dt, stage.renderer.domElement.height);
    stage.render(dt);
    if (!$("hud").hidden) {
      const g = readGnome(S.cur, L, 0);
      hud.set({ score: header(S.cur).score, left: L.runTicks - header(S.cur).tick, flames: g.flames, charges: g.charges, reach: g.reach, boots: g.boots, maxFlames: 3 });
    }
  }

  const loop = new Loop({ tickMs: 1000 / L.tps, onTick, onDraw });

  // ---- input ----
  const unlock = () => sound.unlock();
  addEventListener("pointerdown", unlock, { passive: true });
  addEventListener("keydown", (e) => {
    unlock();
    if (e.code === "Escape") {
      e.preventDefault();
      if (screens.sidePanel) screens.back();
      else if (screens.top === "pause") resume();
      else if (!screens.top && PLAYING.has(S.mode)) pause();
      return;
    }
    // Keys steer the gnome only when no card is open, so Space and Enter
    // still press the buttons on a card.
    if (!screens.top && (S.mode === "day" || S.mode === "practice")) keys.onKeyDown(e);
  });
  addEventListener("keyup", (e) => keys.onKeyUp(e));
  addEventListener("blur", () => {
    keys.clear();
    pause();
  });
  doc.addEventListener("visibilitychange", () => doc.hidden && pause());
  addEventListener("resize", () => { stage.resize(); S.forceDraw = true; });

  const on = (id, fn) =>
    $(id).addEventListener("click", () => {
      sound.play("ui");
      fn();
    });
  on("play-day", () => startRun("day"));
  on("play-practice", () => startRun("practice"));
  on("play-watch", () => startRun("watch"));
  on("open-how", () => screens.open("how"));
  on("open-board", openBoard);
  on("open-settings", () => screens.open("settings"));
  on("hud-pause", pause);
  on("resume", resume);
  on("quit", toTitle);
  on("res-save", () => saveRun());
  on("pending-save", () => saveRun($("pending-note"), $("pending-save")));
  on("res-again", () => startRun(S.mode === "watch" ? "watch" : S.lastRun?.mode ?? "day"));
  on("res-replay", () => S.lastRun && startRun("replay", { seed: S.lastRun.seed, bytes: S.lastRun.bytes }));
  on("res-title-btn", toTitle);

  castPicker($("cast"), CAST, settings.pick, (id) => {
    settings.pick = id;
    prefs.saveSettings(store, settings);
    sound.play("ui");
    if (S.mode === "attract") startRun("attract");
  });

  // Pictures of the game's own 3D models: the charge and the kit for the
  // HUD, the title and the tab icon, then each Knocker's portrait.
  try {
    const icons = renderIcons(tokens);
    for (const el of document.querySelectorAll("[data-thumb]")) {
      const img = new Image();
      img.src = icons[el.dataset.thumb];
      img.alt = "";
      img.className = (el.getAttribute("class") ?? "") + " rendered";
      el.replaceWith(img);
    }
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = icons.charge;
  } catch (e) {
    console.warn("redknock: icons not rendered, keeping the drawn ones", e);
  }
  renderPortraits(MODELS, CAST, (id, url) => {
    const old = $("cast").querySelector(`[data-id="${id}"] .portrait`);
    if (!old) return;
    const img = new Image();
    img.src = url;
    img.alt = "";
    img.className = "portrait rendered";
    old.replaceWith(img);
  }).catch((e) => console.warn("redknock: portraits not rendered, keeping the drawn ones", e));

  // ---- go ----
  bindSettings();
  applySettings();
  // Bounded: a hung node must not leave the loading card up (S3-18);
  // learnDay falls back to this device's clock and offline play.
  say("Waking the rivals…", 82);
  await withTimeout(() => learnDay(), 12000, "The realm").catch(() => {});
  say("The Deep is awake.", 100);
  castFor();
  fillTitle();
  $("loading").classList.remove("show");
  toTitle();
  loop.start();
  // The first frames build materials and load models; let them settle
  // before anyone measures (07-testing.md, performance budget).
  S.gnomes.ready.catch(() => {});
  globalThis.redknock = Object.freeze({
    version: rules.version,
    mode: () => S.mode,
    tick: () => rules.tick(),
    // Read-only renderer counts for perf/leak checks (07-testing.md).
    renderInfo: () => {
      const i = stage.renderer.info;
      return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0 };
    },
  });
}

function failed(err) {
  // Boot failure, in human words: never a raw load path or fetch error.
  const o = doc.getElementById("loading");
  o?.classList.add("show");
  const msg = String(err?.message ?? err ?? "");
  const webgl = /WebGL/.test(msg);
  const t = doc.getElementById("loading-text");
  if (t) {
    t.textContent = webgl
      ? "Red Knock draws with WebGL, and this browser could not start it."
      : "The Deep could not be woken: part of the game did not load.";
  }
  const help = doc.getElementById("loading-help");
  if (help) {
    help.hidden = false;
    help.textContent = webgl
      ? "Try a browser with WebGL switched on, or turn hardware acceleration back on in its settings."
      : "Check your connection and try again. If you are running a copy you built yourself, rebuild it with scripts/build-dist.sh so every game file is present, then reload.";
  }
  const retry = doc.getElementById("loading-retry");
  if (retry) {
    retry.hidden = false;
    retry.onclick = () => location.reload();
    retry.focus();
  }
}

function applyCssTokens(tokens) {
  const r = doc.documentElement.style;
  const ui = tokens.core.ui;
  r.setProperty("--ink", ui.ink);
  r.setProperty("--paper", ui.paper);
  r.setProperty("--panel", ui.panel);
  r.setProperty("--muted", ui.muted);
  r.setProperty("--line", ui.line);
  r.setProperty("--danger", tokens.core.danger);
  r.setProperty("--lantern", tokens.core.lantern[0]);
  r.setProperty("--ore", tokens.core.ore);
  r.setProperty("--band", tokens.core.charge.band);
  r.setProperty("--charge-paper", tokens.core.charge.paper);
  r.setProperty("--fuse", tokens.core.charge.fuse);
  r.setProperty("--brass", tokens.core.kit.brass);
}

function randomSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] || 1;
}

function safeStorage() {
  try {
    const s = globalThis.localStorage;
    s?.getItem("x");
    return s;
  } catch {
    return undefined;
  }
}
