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
import { Tape, decodeTape, keepPending, loadPending, clearPending, pendingStatus, notePartOne, partOneFor } from "./sim/tape.js";
import { diff } from "./sim/events.js";
import { gnome as readGnome, charge as readCharge, header, End } from "./sim/snapshot.js";
import { Loop } from "./loop/loop.js";
import { Keys } from "./input/keys.js";
import { Chain, OfflineError, UnconfirmedError, preparedFor } from "./chain/gno.js";
import { withTimeout } from "./timeout.js";
import { settings as chainSettings } from "./chain/settings.js";
import { Stage } from "./render/scene.js";
import { Board } from "./render/board.js";
import { Gnomes } from "./render/gnomes.js";
import { Camp } from "./render/camp.js";
import { Lead } from "./render/motion.js";
import { renderIcons, renderPortraits, renderHeart } from "./render/thumbs.js";
import { Effects } from "./render/fx.js";
import { PixelGovernor } from "./render/perf.js";
import { CAST, lineUp } from "./render/cast.js";
import { Sound } from "./audio/audio.js";
import { Screens, Hud, Banner, KitNote, Crew, castPicker, countUp, fillBoard, touchPad } from "./ui/screens.js";
import { Keepers, standing, ordinal, WALL_ROWS } from "./ui/keepers.js";
import { ChapterCard, chapterFor } from "./ui/chapter.js";
import { gainedNote, leftNote, KIT_THUMB } from "./ui/kitnote.js";
import * as prefs from "./ui/prefs.js";
import { Tips, Guide, guideSteps } from "./ui/guide.js";
import { Story, WHY } from "./ui/story.js";
import { SAVE_WORDS, pricedWords, savedWords, failedWords, partTwoUnpricedWords, resumeWords } from "./ui/savenote.js";

const TOKENS = new URL("../design/tokens.json", import.meta.url);
const MODELS = new URL(document.querySelector('meta[name="redknock-models"]')?.content ?? "../assets/gnomes/", document.baseURI);
const DAY_SECONDS = 86400;
const store = safeStorage();
const doc = document;
const $ = (id) => doc.getElementById(id);

const PLAYING = new Set(["day", "practice", "watch", "replay", "ghost"]);
const ORIGIN = Object.freeze({ x: 0, z: 0 });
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
  // The hub: the crew's camp on a ledge above the seam (render/camp.js).
  const camp = new Camp(stage, L, MODELS);
  const sound = new Sound();
  const keys = new Keys();
  const chain = new Chain();
  const screens = new Screens(doc);
  const hud = new Hud(doc, L.tps);
  const banner = new Banner(doc);
  const chapter = new ChapterCard(doc);
  const kitNote = new KitNote(doc);
  const crew = new Crew(doc);
  const keepers = new Keepers(doc);
  const faces = {}; // rendered portraits by Knocker id, as they arrive
  const pad = touchPad(doc, keys);
  const tips = new Tips(doc);
  const guide = new Guide(doc, tips);
  const story = new Story(doc);
  const touch = () => doc.defaultView?.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const tape = new Tape(L.runTicks);
  const lead = new Lead(L.sub); // draws the player's gnome without a tick of lag

  const castIds = CAST.map((c) => c.id);
  const reduceMotionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const osReducedMotion = () => reduceMotionQuery?.matches ?? false;
  reduceMotionQuery?.addEventListener?.("change", () => applySettings());
  const reduceMotionDefault = osReducedMotion();
  const settings = prefs.loadSettings(store, prefs.defaultSettings({ reduceMotion: reduceMotionDefault }), castIds);

  /** Everything about the run on screen. */
  const S = {
    realmRules: null, // the realm's Version(), once read; saving is off when it differs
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
    kitNotes: 0, // the player's pickups this run, so the first note can say kit lasts
    crewView: [null, null, null, null],
  };

  // ---- settings ----
  function applySettings() {
    sound.setVolume(settings.volume);
    sound.setMuted(settings.muted);
    fx.setReducedMotion(settings.reduceMotion);
    // Camera moments and shake: off with the setting or the system's
    // reduced-motion preference, whichever says so (render/camera.js).
    stage.reduceMotion = settings.reduceMotion || osReducedMotion();
    stage.setQuality(settings.quality);
    // The page's own motion (HUD pops, notes) follows the same switch.
    doc.documentElement.classList.toggle("still", settings.reduceMotion);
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
      S.realmRules = info.rules;
      if (info.rules !== rules.version) {
        console.warn(`[redknock] the realm plays rules v${info.rules}; this page has v${rules.version}; saving is off until the page is reloaded`);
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
    S.gnomes.ready.then(() => stage.warm(), () => {}); // their hidden parts too (stars)
    S.pitches = line.map((w) => w.voice);
    S.lineUpFor = settings.pick;
    // Footfalls: a puff of dust and a footstep, the player's loudest.
    S.gnomes.onStep = onStep;
    stage.player = S.gnomes.views[0].root.position; // kept in frame by camera moments
    crew.build(line, faces);
  }

  // ---- starting and ending runs ----
  /**
   * @param {"attract"|"day"|"practice"|"watch"|"replay"|"ghost"} mode
   * @param {{seed?:number, bytes?:Uint8Array, rank?:number, guide?:boolean}} [o]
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
    lead.reset();
    board.reset();
    stage.director.reset();
    stage.director.scale = mode === "attract" ? 0.5 : 1; // calmer behind the title
    sound.rumble(0);
    castFor();
    const th = themeFor(S.seed);
    hud.reset();
    crew.reset();
    kitNote.clear();
    S.kitNotes = 0;
    hud.label(mode === "ghost" ? `Rank ${S.ghostRank}` : MODE_LABEL[mode], th.name);
    banner.clear();
    chapter.clear();
    const playing = PLAYING.has(mode);
    const flying = playing && camp.shown;
    const showHud = () => {
      hud.show(playing);
      pad.show(mode === "day" || mode === "practice");
    };
    if (!flying) showHud(); // from the camp, the HUD waits until the camera lands
    const named =
      mode === "day" ? th.name
      : mode === "practice" ? "Practice cave"
      : mode === "watch" ? "The autopilot"
      : mode === "ghost" ? `Rank ${S.ghostRank}, played back`
      : "Your run, played back";
    if (playing) {
      screens.only(null);
      doc.activeElement?.blur?.(); // a hidden button must not take Space
    }
    loop.speed = 1;
    S.forceDraw = true;
    const begin = () => {
      S.forceDraw = true;
      if (flying) showHud();
      // The first run on a device (or one asked for from How to play)
      // opens with the short guide; the run waits until it ends.
      if ((mode === "day" || mode === "practice") && (o.guide || !prefs.guideSeen(store))) {
        loop.hold();
        guide.start(guideSteps(doc, touch()), () => {
          prefs.markGuide(store, true);
          keys.clear();
          S.forceDraw = true;
          banner.say(named, { ms: 1300 });
          loop.play();
        });
        return;
      }
      // A run of the day or a practice cave opens on its chapter: the
      // zone's number, name and one Knocker's line. The run waits behind it.
      if (mode === "day" || mode === "practice") {
        loop.hold();
        const c = chapterFor(rules.zone(S.seed), th.name, CAST);
        chapter.show(c, faces[c.whoId], () => {
          keys.clear();
          S.forceDraw = true;
          loop.play();
        });
        return;
      }
      if (playing) banner.say(named, { ms: 1300 });
      loop.play();
    };
    // From the camp, the camera goes down to the board first, in one move;
    // the run holds at its first tick until it lands. Long the first time
    // on a device, short after, a cut with reduced motion; a key or a tap
    // skips it.
    if (flying) {
      loop.hold();
      const seconds = stage.reduceMotion ? 0 : prefs.flownDown(store) ? 1.2 : 2.2;
      prefs.markFlown(store);
      camp.fly(seconds, begin);
      return;
    }
    if (camp.shown && mode !== "attract") camp.show(false);
    begin();
  }

  /** One rules tick. Returns false when the run is over. */
  function onTick() {
    const tick = rules.tick();
    let sym = 0;
    switch (S.mode) {
      case "day":
      case "practice":
        sym = keys.symbolForTick(readGnome(S.cur, L, 0).dir);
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
    if (S.mode === "day" || S.mode === "practice") keys.afterTick(readGnome(S.cur, L, 0).dir);
    lead.sentDir(sym % 5);

    const now = performance.now() / 1000;
    const events = diff(S.prev, S.cur, L, (n) => rules.caveSquare(n));
    fx.react(events);
    S.gnomes.react(events, now);
    stage.director.react(events, S.prev, S.cur, stage.player ?? ORIGIN);
    if (S.mode !== "attract") {
      sound.react(events, S.pitches);
      kitFeedback(events);
      fuseWarning();
      caveRumble();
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

  /** Names what the player's own pickup gave; a rival's is a glint only. */
  function kitFeedback(events) {
    for (const e of events) {
      if (e.kind === "pickup") {
        if (e.gnome === 0) kitNote.show(gainedNote(e.count, readGnome(S.cur, L, 0), S.kitNotes++ === 0), KIT_THUMB[e.count]);
        else if (e.gnome > 0) crew.glint(e.gnome);
      } else if (e.kind === "left" && e.gnome === 0) {
        kitNote.show(leftNote(e.count), KIT_THUMB[e.count]);
      }
    }
  }

  /** The player's own lit fuses sputter, softly (rivals' fuses are seen,
   * not heard, so the mix stays clear); a quick tick for each of the
   * player's charges in its last moments. */
  function fuseWarning() {
    const last = tokens.motion.fuseFastPulseLastTicks;
    let mine = -1;
    let ticked = false;
    for (let c = 0; c < L.maxCharges4; c++) {
      const ch = readCharge(S.cur, L, c);
      if (!ch.live) continue;
      const level = 1 - Math.min(1, ch.fuse / L.fuseTicks);
      if (ch.owner === 0) mine = Math.max(mine, level);
      if (!ticked && ch.owner === 0 && ch.fuse <= last && ch.fuse % 4 === 0) {
        sound.play("fuse");
        ticked = true;
      }
    }
    if (mine >= 0) sound.sputter(mine, 1);
  }

  /** The cave-in's rumble builds from the Deep waking to the end. */
  function caveRumble() {
    const t = header(S.cur).tick;
    sound.rumble(t < L.caveInStart ? 0 : 0.15 + 0.85 * ((t - L.caveInStart) / (L.runTicks - L.caveInStart)));
  }

  /** A footfall drawn on screen (render/gnomes.js onStep). */
  function onStep(i, pos, weight, boots) {
    fx.step(pos, weight);
    if (S.mode === "attract" || !loop.ticking) return;
    const me = stage.player;
    const far = i === 0 || !me ? 0 : Math.hypot(pos.x - me.x, pos.z - me.z);
    sound.step(weight, i === 0 ? 1 : 0.42 / (1 + far * 0.18), boots, S.pitches[i] ?? 1);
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
    sound.rumble(0);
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
    const st = pendingStatus(run, { today: S.day, rulesVersion: rules.version, realmRules: S.realmRules ?? null });
    if ((st === "today" || st === "yesterday") && run.seed !== rules.daySeed(run.day)) return "wrong-seed";
    return st;
  }
  function pendingProblem(run) {
    switch (statusOf(run)) {
      case "wrong-rules":
        return `That run was played under rules v${run.rules}; this page plays v${rules.version}, so it can't be saved from here. It is kept on this device only.`;
      case "realm-rules":
        return `The realm now plays rules v${S.realmRules} and this page plays v${rules.version}, so saving is off to keep you from paying for a run the realm would refuse. Reload the page to get the current rules; your run stays on this device.`;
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
    // Nobody is hurt: a knocked Knocker is knocked silly and loses a flame.
    const titles = { [End.Time]: "The seam closes", [End.Out]: "Your lantern went out", [End.LastStand]: "Last lantern still lit!" };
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
              ? "Your first scored run on today's seam."
              : "No score yet today, so there is no best to keep. Crack some rock!";
      // Where this run would stand on the Keepers wall, if the wall was read.
      const rows = wall.get(S.day)?.rows;
      if (rows && r.agrees && r.score > 0) {
        const at = standing(rows, r.score);
        best.textContent += at > WALL_ROWS ? ` It isn't in today's top ${WALL_ROWS} yet.` : ` Carved, it would stand ${ordinal(at)} on today's Keepers wall.`;
      }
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
      if (!r.keptYesterday) save.textContent = "Carve it into the mountain";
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
    const score = prefs.points(run.score);
    const when = run.day === S.day ? "today" : "yesterday";
    const show = (w) => {
      note.textContent = w.note;
      if (w.button) save.textContent = w.button;
      if (w.hide) save.hidden = true;
    };
    const done = (r, already = false) => {
      clearPending(store, run); // only this run: a newer kept run survives
      preparedSave = null;
      save.hidden = true;
      note.textContent = savedWords(r, when, already);
      if (save.id === "pending-save") fillTitle();
    };
    save.disabled = true;
    // Saving is priced first and approved second, for one approval or two.
    // The pending run is cleared only once the realm shows the run.
    // An estimate counts only where the player saw it (this note).
    const prep = preparedFor(preparedSave, run) && preparedSave.shownIn === note.id ? preparedSave : null;
    const stage = prep?.stage ?? "price";
    try {
      if (!prep) {
        // Step 1: connect, read the realm, price the next approval. No
        // approval pop-up yet.
        note.textContent = SAVE_WORDS.pricing;
        const p = await chain.prepareSave(run, { partOne: partOneFor(store, run), today: S.day });
        if (p.saved) return done(p.saved, true);
        preparedSave = { ...p, shownIn: note.id };
        show(pricedWords(p, score));
      } else if (stage === "single") {
        note.textContent = SAVE_WORDS.sendingSingle;
        done(await chain.submit(run, prep));
      } else if (stage === "start") {
        // Approval 1 of 2. The note on this device is written first, so a
        // closed tab mid-approval can still find part one after a reload.
        note.textContent = SAVE_WORDS.sendingPart1;
        const runs = Number.isInteger(prep.baseline?.runs) ? prep.baseline.runs : undefined;
        notePartOne(store, run, { caller: prep.caller, runs });
        await chain.savePartOne(run, prep);
        notePartOne(store, run, { caller: prep.caller, runs, confirmed: true });
        preparedSave = null;
        try {
          preparedSave = { ...(await chain.prepareFinish(run, { today: S.day })), shownIn: note.id };
          show(pricedWords(preparedSave, score));
        } catch (e) {
          show(e?.code === "part-one-gone" ? failedWords("finish", e) : partTwoUnpricedWords(e));
        }
      } else {
        // Approval 2 of 2.
        note.textContent = SAVE_WORDS.sendingPart2;
        done(await chain.finishSave(run, prep));
      }
      save.disabled = false;
    } catch (e) {
      save.disabled = false;
      if (e.code === "adena-missing") {
        note.textContent = `Not saved yet: ${e.message} `;
        const a = document.createElement("a");
        a.href = e.installURL;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "Install Adena";
        note.append(a, document.createTextNode(" — then reload this page and save again."));
        return;
      }
      if (e instanceof OfflineError) {
        note.textContent = e.message;
        return;
      }
      // Unconfirmed, refused, part one gone or the account switched: price
      // again from the realm's state next time, never a blind resend. A
      // plain refusal keeps the estimate the player has already seen.
      if (e instanceof UnconfirmedError || e.code === "part-one-gone" || e.code === "account-changed" || e.code === "day-closed") preparedSave = null;
      if (stage === "price") {
        note.textContent = `Not saved: ${e.message}`;
        return;
      }
      show(failedWords(stage, e, preparedSave?.estimate ?? null));
    }
  }

  // ---- title ----
  function toTitle() {
    clearTimeout(S.endTimer);
    chapter.clear();
    const today = Math.floor(Date.now() / 1000 / DAY_SECONDS);
    if (today !== S.day) learnDay().then(fillTitle);
    else fillTitle();
    hud.show(false);
    pad.show(false);
    banner.clear();
    kitNote.clear();
    screens.only("title");
    startRun("attract");
    camp.setHero(settings.pick);
    camp.show(true);
  }

  function fillTitle() {
    const th = tokens.themes[tokens.zoneThemes[rules.zone(S.daySeed)]];
    const ends = (S.day + 1) * DAY_SECONDS * 1000 - Date.now();
    const hrs = Math.max(0, Math.floor(ends / 3600000));
    const mins = Math.max(0, Math.floor((ends % 3600000) / 60000));
    // Today's seam, as one line: its name lit, then how long it stays open.
    const line0 = $("day-line");
    const name = doc.createElement("b");
    name.textContent = th?.name ?? "the Deep";
    const words = doc.createElement("span");
    words.append("Today's seam: ", name, ` \u00b7 new seam in ${hrs}\u00a0h ${mins}\u00a0min`);
    line0.replaceChildren(words);
    line0.dataset.tipHead = "Today's seam";
    line0.dataset.tip = "The mountain opens one seam a day, and every Knocker goes down the same one. A new one opens at midnight UTC.";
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
        if (chain.online) checkPartOne(pending, when);
      } else {
        line.textContent = pendingProblem(pending);
        pendingSave.hidden = true;
      }
    }
    fillKeepers();
    $("foot").textContent = chain.online
      ? `Day ${S.day} · ${S.connected ? `connected to ${chainSettings.network}` : `can't reach ${chainSettings.network}, so the day comes from this device's clock`} · Rules v${rules.version} · realm ${chain.realmPath}`
      : chain.config.offline
        ? `Rules v${rules.version} · offline build: runs are played and checked here and kept on this device.`
        : `Rules v${rules.version} · chain not configured (${chain.config.problems.join("; ")}); playing offline.`;
  }

  // A long run saved in two parts may have part one waiting on the chain
  // (a closed wallet, a reload). The device remembers which account sent
  // it, so this is a free read with no wallet: offer part two only when
  // the realm's waiting run matches this one (day, claimed score, ticks).
  let partOneCheck = 0;
  async function checkPartOne(run, when) {
    const mark = partOneFor(store, run);
    if (!mark) return;
    const token = ++partOneCheck;
    let r;
    try {
      r = await withTimeout(() => chain.resume(run, mark, { today: S.day }), 10000, "The realm");
    } catch {
      return; // keep the plain note: pressing save reads the realm again
    }
    const line = $("pending-line");
    const pendingSave = $("pending-save");
    const still = loadPending(store, { maxTicks: L.runTicks });
    if (token !== partOneCheck || line.hidden || !still || still.at !== run.at || still.tape !== run.tape) return;
    if (pendingSave.disabled) return; // a save is under way; it says its own words
    if (r.offer === "saved") clearPending(store, run);
    const w = resumeWords(r, prefs.points(run.score), when);
    if (!w) return;
    line.textContent = w.line;
    pendingSave.hidden = !w.button;
    if (w.button) pendingSave.textContent = w.button;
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
      console.warn("redknock: leaderboard", e);
      status.textContent = "The leaderboard couldn't be reached just now. Check your connection, then open it again.";
    }
  }

  async function watchGhost(rank, day = S.day, say = (t) => ($("board-status").textContent = t)) {
    say(`Reading rank ${rank}'s run from the realm…`);
    try {
      const seed = day === S.day ? S.daySeed : rules.daySeed(day);
      const text = await chain.runInputs(day, rank);
      const check = rules.replay(seed, text);
      const bytes = decodeTape(text, L.runTicks);
      if (check.error || !bytes) {
        say(`Rank ${rank}'s run didn't replay on this page's rules (${check.error ?? "unreadable"}).`);
        return;
      }
      startRun("ghost", { bytes, rank, seed });
    } catch (e) {
      console.warn("redknock: run inputs", e);
      say(`Rank ${rank}'s run couldn't be read just now. Try again in a moment.`);
    }
  }

  // ---- the Keepers wall on the hub ----
  // Read from the realm when the hub opens, at most once a minute a day.
  const wall = new Map(); // day -> {at, rows}
  let wallToken = 0;
  keepers.onPick = () => fillKeepers();
  async function fillKeepers() {
    const which = keepers.which;
    const day = which === "today" ? S.day : S.day - 1;
    const token = ++wallToken;
    const best = prefs.loadBests(store)[S.day] ?? 0;
    const bestLine = (rows) => {
      if (which !== "today" || !best) return null;
      if (!rows) return `Your best today on this device: ${prefs.points(best)}.`;
      const at = standing(rows, best);
      if (at > WALL_ROWS) return `Your best today, ${prefs.points(best)}, is not in the top ${WALL_ROWS} yet. A better run could still be carved.`;
      return `Your best today, ${prefs.points(best)}, would stand ${ordinal(at)} on the wall.`;
    };
    if (!chain.online) {
      keepers.say("This build plays offline: runs are checked and kept on this device, and nothing is carved.");
      keepers.yours(bestLine(null));
      return;
    }
    const known = wall.get(day);
    if (!known) keepers.say(which === "today" ? "Reading today's wall from the realm…" : "Reading yesterday's wall…");
    let rows = known?.rows ?? null;
    if (!known || Date.now() - known.at > 60000) {
      try {
        rows = await withTimeout(() => chain.leaderboard(day), 10000, "The realm");
        wall.set(day, { at: Date.now(), rows });
      } catch (e) {
        console.warn("redknock: keepers wall", e);
        if (token !== wallToken) return;
        if (!rows) {
          keepers.say("The mountain is quiet right now. Your run still counts here.");
          keepers.yours(bestLine(null));
          return;
        }
      }
    }
    if (token !== wallToken) return;
    if (!rows.length) {
      keepers.say(which === "today" ? "No names carved yet today. The first run saved takes the top line." : "Nobody was carved yesterday.");
    } else {
      keepers.rows(rows, (rank) => watchGhost(rank, day, (t) => keepers.yours(t)));
    }
    keepers.yours(bestLine(rows));
  }

  // ---- pause ----
  function pause() {
    if (!PLAYING.has(S.mode) || !loop.ticking) return;
    loop.hold();
    sound.rumble(0); // the cave-in's rumble comes back with the next tick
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
    const interval = camp.flight ? 0 : S.mode === "attract" ? 1000 / 30 : !loop.ticking ? 1000 / 15 : 0;
    if (!S.forceDraw && interval && S.lastRender >= 0 && nowMs - S.lastRender < interval - 1) return;
    S.forceDraw = false;
    // Dynamic resolution judges play only, where every frame is drawn.
    if (interval || S.lastRender < 0) governor.reset();
    else if (governor.frame(nowMs - S.lastRender) && !stage.stepDown()) governor.done = true;
    S.lastRender = nowMs;
    const now = nowMs / 1000;
    const dt = S.lastDraw < 0 ? 0 : Math.min(now - S.lastDraw, 0.1);
    S.lastDraw = now;
    board.update(S.prev, S.cur, alpha, now);
    S.gnomes.update(S.prev, S.cur, alpha, dt, now, leadFor());
    fx.update(dt, stage.renderer.domElement.height);
    camp.update(dt, now);
    camp.frame(dt);
    stage.render(dt);
    if (!$("hud").hidden) {
      const g = readGnome(S.cur, L, 0);
      hud.set({ score: header(S.cur).score, left: L.runTicks - header(S.cur).tick, flames: g.flames, charges: g.charges, reach: g.reach, boots: g.boots, maxFlames: 3 });
      for (let i = 0; i < L.gnomeCount; i++) S.crewView[i] = readGnome(S.cur, L, i);
      crew.set(S.crewView, 3);
    }
  }

  /** The player's gnome is drawn ahead when the next input is known. */
  function leadFor() {
    if (!loop.ticking) return null;
    const tick = header(S.cur).tick;
    let intent;
    if (S.mode === "day" || S.mode === "practice") intent = keys.peekDir();
    else if (S.mode === "replay" || S.mode === "ghost") intent = S.replay && tick < S.replay.length ? S.replay[tick] % 5 : 0;
    else return null; // the autopilot decides at the tick: plain interpolation
    return { lead, intent, tick };
  }

  const governor = new PixelGovernor(); // dynamic resolution (render/perf.js)
  const loop = new Loop({ tickMs: 1000 / L.tps, onTick, onDraw });

  // ---- input ----
  const unlock = () => sound.unlock();
  addEventListener("pointerdown", unlock, { passive: true });
  addEventListener("keydown", (e) => {
    unlock();
    // The guide takes the keys while it shows: Escape skips it, Space and
    // Enter press its focused button, nothing steers the gnome.
    // Any key lands the camera move at once.
    if (camp.flight) {
      e.preventDefault();
      camp.skip();
      return;
    }
    // Any key starts the run from its chapter card.
    if (chapter.open) {
      e.preventDefault();
      chapter.skip();
      return;
    }
    // The story takes the keys while it is told: Escape skips it.
    if (story.open) {
      if (e.code === "Escape") {
        e.preventDefault();
        story.finish();
      }
      return;
    }
    if (guide.open) {
      if (e.code === "Escape") {
        e.preventDefault();
        guide.finish();
      }
      return;
    }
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
  addEventListener("pointerdown", () => {
    if (camp.flight) camp.skip();
    else chapter.skip();
  });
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
  on("open-story", () => tellStory());
  on("how-story", () => { screens.back(); tellStory(); });
  on("how-tour", () => startRun("practice", { guide: true }));
  on("set-tour", () => startRun("practice", { guide: true }));
  on("hud-pause", pause);
  on("resume", resume);
  on("quit", toTitle);
  on("res-save", () => saveRun());
  on("pending-save", () => saveRun($("pending-note"), $("pending-save")));
  on("res-again", () => startRun(S.mode === "watch" ? "watch" : S.lastRun?.mode ?? "day"));
  on("res-replay", () => S.lastRun && startRun("replay", { seed: S.lastRun.seed, bytes: S.lastRun.bytes }));
  on("res-title-btn", toTitle);

  // The Knocker you picked, standing on the right of the title with their
  // reason for going down (docs/lore.md).
  function showHero(id) {
    const c = CAST.find((x) => x.id === id) ?? CAST[0];
    $("hero-name").textContent = c.name;
    $("hero-role").textContent = c.title;
    $("hero-why").textContent = WHY[c.id] ?? "";
  }

  function storyPictures() {
    story.setPictures({ faces, cast: CAST, four: lineUp(settings.pick) });
  }

  // The opening story: told once on a first visit, and again on request.
  function tellStory(done) {
    storyPictures();
    story.start(() => {
      prefs.markStory(store);
      if (screens.top) screens.reveal(screens.top);
      done?.();
    });
  }

  castPicker($("cast"), CAST, settings.pick, (id) => {
    settings.pick = id;
    showHero(id);
    camp.setHero(id);
    prefs.saveSettings(store, settings);
    sound.play("ui");
    if (S.mode === "attract") startRun("attract");
  });

  // Pictures of the game's own 3D models: the charge and the kit for the
  // HUD, the title and the tab icon, then each Knocker's portrait.
  try {
    const icons = renderIcons(tokens);
    kitNote.setIcons(icons);
    for (const el of document.querySelectorAll("[data-thumb]")) {
      const img = new Image();
      img.src = icons[el.dataset.thumb];
      img.alt = "";
      img.className = (el.getAttribute("class") ?? "") + " rendered";
      el.replaceWith(img);
    }
    story.setPictures({ charge: icons.charge });
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = icons.charge;
  } catch (e) {
    console.warn("redknock: icons not rendered, keeping the drawn ones", e);
  }
  try {
    story.setPictures({ heart: renderHeart() });
  } catch (e) {
    console.warn("redknock: the Ember Heart not rendered", e);
  }
  renderPortraits(MODELS, CAST, (id, url) => {
    faces[id] = url;
    if (story.open) storyPictures();
    crew.setFace(id, url);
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
  showHero(settings.pick);
  loop.start();
  if (!prefs.storySeen(store)) tellStory();
  // The first frames build materials and load models; let them settle
  // before anyone measures (07-testing.md, performance budget).
  S.gnomes.ready.catch(() => {});
  globalThis.redknock = Object.freeze({
    version: rules.version,
    mode: () => S.mode,
    tick: () => rules.tick(),
    // Read-only renderer counts for perf/leak checks (07-testing.md).
    renderInfo: () => stage.costs(),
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
  // The four crew colours, player first (the lantern, the ring, the HUD).
  tokens.core.lantern.forEach((c, i) => r.setProperty(`--crew-${i}`, c));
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
