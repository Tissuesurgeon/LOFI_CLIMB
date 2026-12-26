import { weekOf } from "@lofi/sim";
import Phaser from "phaser";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Device, HapticKind } from "./device/types.js";
import { GameAudio } from "./game/audio.js";
import {
  DAILY_KEY,
  dailyNumber,
  dailySeed,
  dayOf,
  parseDaily,
  recordDaily,
  shareGrid,
  type DailyRecord,
} from "./game/daily.js";
import { GhostRunner } from "./game/ghost.js";
import { HITSTOP_BASE_MS, hitstopMs } from "./game/hitstop.js";
import { InputQueue } from "./game/inputQueue.js";
import { RunScene } from "./game/RunScene.js";
import {
  finishPractice,
  liveRank,
  parseRuns,
  PRACTICE_BEST_KEY,
  PRACTICE_GHOST_KEY,
  RULES,
  rememberRun,
  RUNS_KEY,
  seedStoredRuns,
  weekBoard,
  snapshotOf,
  runEnded,
  startPractice,
  startPrize,
  tickPractice,
  type PracticeGhost,
  type PracticeRun,
  type PracticeRunRecord,
  type PracticeSnapshot,
} from "./game/practice.js";
import { popText, type RunEvent } from "./game/runEvents.js";
import { dueTip } from "./game/tips.js";
import {
  defaultSettings,
  parseSettings,
  parseTips,
  SETTINGS_KEY,
  TIPS_KEY,
  type Settings as SettingsValue,
  type TipKey,
} from "./game/settings.js";
import { t } from "./i18n/index.js";
import { Board, type BoardTab } from "./screens/Board.js";
import { PrizeBoundary } from "./screens/PrizeBoundary.js";
import { GameShell } from "./screens/GameShell.js";
import { Hud, type Pop } from "./screens/Hud.js";
import { Countdown, PauseCard } from "./screens/PauseCard.js";
import { RunOver } from "./screens/RunOver.js";
import { Settings } from "./screens/Settings.js";
import { LoadingCard } from "./screens/LoadingCard.js";
import { StartScreen } from "./screens/StartScreen.js";
import { WalletButton } from "./screens/WalletButton.js";
import { shareDaily, sharePractice } from "./social/share.js";
import { readLaunchParams } from "./social/params.js";
import { parsePending, PRIZE_TRY_KEY, rulesOf, type PrizeTry } from "./prize/prizeRun.js";
import type { PrizeScreen } from "./prize/PrizeLayer.js";
import { decodeRace, raceCodeFromHash, raceUrl, type Rival } from "./social/raceLink.js";

type Mode = "start" | "play" | "over";
/** A practice run on a fresh course, the day's shared course, or a run started on chain: a prize try or a ranked run. */
type RunKind = "practice" | "daily" | "prize";

const PrizeLayer = lazy(() => import("./prize/PrizeLayer.js"));
const LiveBoard = lazy(() => import("./prize/LiveBoard.js"));
/** Without a server address and a published contract the game is practice only. */
const HAS_PRIZES = Boolean(import.meta.env.VITE_CONVEX_URL && import.meta.env.VITE_PRIZES);
/** A shared challenge link (`?challenge=0x...`). */
const CHALLENGE_LAUNCH = HAS_PRIZES && typeof window !== "undefined" ? readLaunchParams(window.location.search).challenge : undefined;

// Capture before App's mount effect strips launch params from the URL.
const DEMO =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("demo");
/** A shared daily link (`?daily`) makes the daily climb the start screen's main button. */
const DAILY_LAUNCH =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("daily");
/** A friend's run from a race link (`#race=...`), read before the URL is tidied. */
const RACE_CODE = typeof window !== "undefined" ? raceCodeFromHash(window.location.hash) : null;

const TICK_MS = 1000 / 60;
const RESTART_GUARD_MS = 300;
const COUNTDOWN_MS = 1500;
const POP_MS = 900;
const MAX_POPS = 5;
const TIP_MS = 2400;
const SHARE_NOTE_MS = 2200;

/** Taps on these restart nothing: they do their own thing. */
const NOT_A_RESTART = "button, a, input, select, textarea, label, .connect-slot, .connect-menu";

const DEMO_POP: Pop = { id: -1, text: "+50 near miss", x: 0.5, y: 0.32, tone: "near" };

function seedFromLocation(): bigint | undefined {
  if (typeof window === "undefined") return undefined;
  const seedQ = new URLSearchParams(window.location.search).get("seed");
  return seedQ && /^[0-9]+$/.test(seedQ) ? BigInt(seedQ) : undefined;
}

function hapticFor(e: RunEvent): HapticKind | null {
  switch (e.type) {
    case "nearMiss":
      return "nearMiss";
    case "flake":
      return e.golden ? "golden" : "flake";
    case "smash":
      return "smash";
    case "milestone":
      return "milestone";
    case "crash":
      return "crash";
    default:
      return null;
  }
}

function toneFor(e: RunEvent): Pop["tone"] {
  if (e.type === "nearMiss") return "near";
  if (e.type === "flake" && e.golden) return "gold";
  if (e.type === "clear" && e.smashed) return "gold";
  if (e.type === "milestone") return "milestone";
  return "plain";
}

function tipText(key: TipKey, touch: boolean): string {
  if (key === "big") return t("tipBig");
  if (key === "star") return t("tipStar");
  if (key === "owlLow") return t("tipOwlLow");
  if (key === "owlMid") return touch ? t("tipOwlMidTouch") : t("tipOwlMidKeys");
  return t("tipOwlHigh");
}

export function App(props: { device: Device }) {
  const { device } = props;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<RunScene | null>(null);
  const runRef = useRef<PracticeRun | null>(null);
  const ghostRunRef = useRef<GhostRunner | null>(null);
  const queueRef = useRef(new InputQueue());
  const audioRef = useRef<GameAudio | null>(null);
  if (!audioRef.current) audioRef.current = new GameAudio();
  const overAtRef = useRef(0);
  const snapRef = useRef<PracticeSnapshot | null>(null);
  const pausedRef = useRef(false);
  const countdownUntilRef = useRef(0);
  const prevPosRef = useRef({ x: 0, y: 0 });
  const popIdRef = useRef(0);
  const tipsSeenRef = useRef<Set<TipKey>>(new Set());
  const tipTimerRef = useRef(0);
  const [mode, setMode] = useState<Mode>("start");
  const [snap, setSnap] = useState<PracticeSnapshot | null>(null);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [boardTab, setBoardTab] = useState<BoardTab>("week");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [flashPoints, setFlashPoints] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [touch, setTouch] = useState(false);
  const [ghost, setGhost] = useState<PracticeGhost | null>(null);
  const [runs, setRuns] = useState<PracticeRunRecord[]>([]);
  /** When the latest run ended, to mark it on the board. */
  const [lastRunAt, setLastRunAt] = useState<number | undefined>(undefined);
  const [pops, setPops] = useState<Pop[]>(DEMO ? [DEMO_POP] : []);
  const [tip, setTip] = useState<string | null>(null);
  const [kind, setKind] = useState<RunKind>("practice");
  const [daily, setDaily] = useState<DailyRecord | null>(null);
  const [dailyImproved, setDailyImproved] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  // Replaying the friend's run is the check on its score, so do it once, up front.
  const [rival] = useState<Rival | null>(() => (RACE_CODE ? decodeRace(RACE_CODE) : null));
  /** The open prize screen, if any. */
  const [prize, setPrize] = useState<PrizeScreen | null>(CHALLENGE_LAUNCH ? { kind: "challenge", id: CHALLENGE_LAUNCH } : null);
  const attemptRef = useRef<PrizeTry | null>(null);
  /** Art still loading: a run asked for now starts when it is in, so nobody runs on an empty screen. */
  const artReadyRef = useRef(false);
  const waitingRunRef = useRef<(() => void) | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [artLoaded, setArtLoaded] = useState(0);
  const [racing, setRacing] = useState(false);
  const racingRef = useRef(false);
  const lastGhostRef = useRef<PracticeGhost | null>(null);
  const freezeUntilRef = useRef(0);
  /** The live run has already passed the best score, so Lofi cheers for it once. */
  const passedBestRef = useRef(false);
  /** The run-over card waits for the crash to play out. */
  const [cardReady, setCardReady] = useState(false);
  const kindRef = useRef<RunKind>(kind);
  kindRef.current = kind;
  const dailyRef = useRef(daily);
  dailyRef.current = daily;
  const [settings, setSettings] = useState<SettingsValue>(() => defaultSettings(device.reducedMotion()));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const touchRef = useRef(touch);
  touchRef.current = touch;

  useEffect(() => {
    if (snap) return;
    // The week on the start screen is the course Play will run.
    if (!runRef.current) runRef.current = startPractice(best, seedFromLocation());
    setSnap(snapshotOf(runRef.current));
  }, [snap, best]);

  useEffect(() => {
    void Promise.all([
      device.storage.get(PRACTICE_BEST_KEY),
      device.storage.get(PRACTICE_GHOST_KEY),
      device.storage.get(RUNS_KEY),
      device.storage.get(SETTINGS_KEY),
      device.storage.get(TIPS_KEY),
      device.storage.get(DAILY_KEY),
    ]).then(([bestRaw, ghostRaw, runsRaw, settingsRaw, tipsRaw, dailyRaw]) => {
      setDaily(parseDaily(dailyRaw, dayOf(Date.now())));
      setSettings(parseSettings(settingsRaw, defaultSettings(device.reducedMotion())));
      tipsSeenRef.current = parseTips(tipsRaw);
      const n = Number(bestRaw ?? "0");
      const storedBest = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      if (storedBest > 0) setBest(storedBest);
      let ghost: PracticeGhost | null = null;
      if (ghostRaw) {
        try {
          ghost = JSON.parse(ghostRaw) as PracticeGhost;
          // A run recorded under older rules would replay differently, so it cannot be raced.
          if (ghost?.rules === RULES) setGhost(ghost);
        } catch {
          ghost = null;
        }
      }
      const parsed = parseRuns(runsRaw);
      if (parsed.length > 0) {
        setRuns(parsed);
        return;
      }
      const seeded = seedStoredRuns(storedBest, ghost, weekOf(Date.now()));
      if (seeded.length === 0) return;
      setRuns(seeded);
      void device.storage.set(RUNS_KEY, JSON.stringify(seeded));
    });
    const params = new URLSearchParams(window.location.search);
    const keep = new URLSearchParams();
    if (params.has("demo")) keep.set("demo", params.get("demo") || "1");
    if (params.has("seed")) keep.set("seed", params.get("seed") || "");
    const qs = keep.toString();
    history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
  }, [device]);

  // A finished try that was not saved yet comes back after a reload.
  useEffect(() => {
    if (!HAS_PRIZES) return;
    void device.storage.get(PRIZE_TRY_KEY).then((raw) => {
      const pending = parsePending(raw, Date.now());
      if (pending) setPrize({ kind: "over", attempt: pending });
    });
  }, [device]);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const syncTouch = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const portraitPhone = window.innerWidth <= 820 && window.innerHeight >= window.innerWidth;
      setTouch(coarse || portraitPhone);
    };
    syncTouch();
    window.addEventListener("resize", syncTouch);
    // Browsers keep audio locked until a gesture; any tap or key unlocks it.
    const unlock = () => audioRef.current?.unlock();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("resize", syncTouch);
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      window.clearTimeout(tipTimerRef.current);
    };
  }, []);

  // Apply settings wherever they live.
  useEffect(() => {
    audioRef.current?.setSfx(settings.sfx);
    audioRef.current?.setMusic(settings.music);
    sceneRef.current?.setReduceMotion(settings.reduceMotion);
  }, [settings]);

  function changeSettings(next: SettingsValue) {
    setSettings(next);
    void device.storage.set(SETTINGS_KEY, JSON.stringify(next));
  }

  function haptic(kind: HapticKind) {
    if (settingsRef.current.vibration) device.haptic(kind);
  }

  useEffect(() => {
    if (!stageRef.current || gameRef.current) return;
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: stageRef.current,
      backgroundColor: "#B7DFF9",
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: 1280,
        height: 720,
      },
      render: { antialias: true, pixelArt: false, transparent: false },
      scene: [RunScene],
      audio: { noAudio: true },
      banner: false,
    });
    gameRef.current = game;
    game.events.once("ready", () => {
      const scene = game.scene.getScene("run") as RunScene;
      sceneRef.current = scene;
      scene.setReduceMotion(settingsRef.current.reduceMotion);
      scene.bind({
        onArt: setArtLoaded,
        onReady: () => {
          artReadyRef.current = true;
          setWaiting(false);
          const start = waitingRunRef.current;
          waitingRunRef.current = null;
          start?.();
        },
        onJumpDown: () => queueRef.current.pressJump(),
        onJumpUp: () => queueRef.current.releaseJump(),
        onDuckDown: () => queueRef.current.pressDuck(),
        onDuckUp: () => queueRef.current.releaseDuck(),
      });
    });
    return () => {
      game.destroy(true);
      artReadyRef.current = false;
      gameRef.current = null;
      sceneRef.current = null;
    };
  }, [device]);

  /** Sound, buzz, scene effects and HUD pops for the events of one frame. */
  function handleEvents(events: readonly RunEvent[], run: PracticeRun) {
    const audio = audioRef.current;
    const scene = sceneRef.current;
    const fresh: Pop[] = [];
    let anchor: { x: number; y: number } | null = null;
    let nearCombo = 0;
    for (const e of events) {
      if (e.type === "nearMiss") nearCombo = Math.max(nearCombo, e.combo);
      if (e.type === "flake" && e.golden) showTip("star");
      if (e.type === "smash") freezeUntilRef.current = performance.now() + HITSTOP_BASE_MS;
      audio?.play(e);
      const kind = hapticFor(e);
      if (kind) haptic(kind);
      if (e.type === "milestone") {
        setFlashPoints(true);
        window.setTimeout(() => setFlashPoints(false), 220);
      }
      const text = popText(e);
      if (!text) continue;
      anchor ??= scene?.lofiAnchor() ?? { x: 0.3, y: 0.4 };
      popIdRef.current += 1;
      fresh.push({
        id: popIdRef.current,
        text,
        x: anchor.x + (fresh.length % 2 === 0 ? 0.02 : -0.02),
        y: anchor.y - fresh.length * 0.05,
        tone: toneFor(e),
      });
    }
    scene?.react(events, run.sim.state.tick, run.sim.state.x);
    if (nearCombo > 0 && run.sim.state.alive) {
      const hold = hitstopMs(nearCombo);
      freezeUntilRef.current = performance.now() + hold;
      scene?.punch(nearCombo, hold);
    }
    if (fresh.length === 0) return;
    setPops((list) => [...list, ...fresh].slice(-MAX_POPS));
    const ids = new Set(fresh.map((p) => p.id));
    window.setTimeout(() => setPops((list) => list.filter((p) => !ids.has(p.id))), POP_MS);
  }

  /** The first time a new kind of obstacle comes up, say how to get past it. */
  function checkTips(run: PracticeRun) {
    if (run.sim.state.tick % 6 !== 0) return;
    const key = dueTip(run, tipsSeenRef.current);
    if (key) showTip(key);
  }

  /** Shows a tip once ever. */
  function showTip(key: TipKey) {
    if (tipsSeenRef.current.has(key)) return;
    tipsSeenRef.current.add(key);
    void device.storage.set(TIPS_KEY, JSON.stringify([...tipsSeenRef.current]));
    setTip(tipText(key, touchRef.current));
    window.clearTimeout(tipTimerRef.current);
    tipTimerRef.current = window.setTimeout(() => setTip(null), TIP_MS);
  }

  useEffect(() => {
    if (mode !== "play") return;
    let frame = 0;
    let acc = 0;
    let last = performance.now();
    let shownCount = 0;

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const run = runRef.current;
      const scene = sceneRef.current;
      const frozen = Boolean((window as unknown as { __lofiFreeze?: boolean }).__lofiFreeze);
      if (frozen || pausedRef.current) {
        last = now;
        acc = 0;
        if (run && scene) scene.paint(run, snapshotOf(run), null, ghostRunRef.current);
        return;
      }
      if (countdownUntilRef.current > 0) {
        last = now;
        acc = 0;
        const left = countdownUntilRef.current - now;
        if (left <= 0) {
          countdownUntilRef.current = 0;
          shownCount = 0;
          setCountdown(0);
          queueRef.current.reset();
          if (scene) scene.input.enabled = true;
        } else {
          const n = Math.ceil(left / (COUNTDOWN_MS / 3));
          if (n !== shownCount) {
            shownCount = n;
            setCountdown(n);
            audioRef.current?.click();
          }
        }
        if (run && scene) scene.paint(run, snapshotOf(run), null, ghostRunRef.current);
        return;
      }
      // Hit-stop after a near miss: hold the sim, keep painting, and do not bank the time.
      if (now < freezeUntilRef.current) {
        last = now;
        if (run && scene) scene.paint(run, snapshotOf(run), null, ghostRunRef.current);
        return;
      }
      const dt = Math.min(100, now - last);
      last = now;
      acc += dt;
      if (!run || !scene) return;
      if (runEnded(run)) {
        scene.paint(run, snapshotOf(run), null, ghostRunRef.current);
        return;
      }
      // Dev-only handle so headless captures can place the camera near a hazard.
      if (import.meta.env.DEV) (window as unknown as { __lofiRun?: unknown }).__lofiRun = run;
      const events: RunEvent[] = [];
      let steps = 0;
      while (acc >= TICK_MS && steps < 5 && !runEnded(run)) {
        prevPosRef.current = { x: run.sim.state.x, y: run.sim.state.y };
        events.push(...tickPractice(run, queueRef.current.drain(run.sim.state.airborne)));
        ghostRunRef.current?.advanceTo(run.sim.state.tick);
        acc -= TICK_MS;
        steps += 1;
      }
      // A long stall: drop the backlog instead of running fast to catch up.
      if (steps === 5) acc = Math.min(acc, TICK_MS * 0.99);
      const next = snapshotOf(run);
      // The HUD does not need every tick; painting stays at full rate.
      if (next.tick % 3 === 0 || !next.alive || events.length > 0) setSnap(next);
      const prev = prevPosRef.current;
      scene.paint(run, next, { prevX: prev.x, prevY: prev.y, alpha: acc / TICK_MS }, ghostRunRef.current);
      if (events.length > 0) handleEvents(events, run);
      if (kindRef.current !== "prize" && !passedBestRef.current && best > 0 && next.alive && next.points > best) {
        passedBestRef.current = true;
        scene.cheer(next.tick);
      }
      if (next.alive) checkTips(run);
      if (runEnded(run)) {
        if (overAtRef.current !== 0) return;
        overAtRef.current = Date.now();
        audioRef.current?.stopMusic();
        const finished = finishPractice(run);
        const attempt = attemptRef.current;
        if (kindRef.current === "prize" && attempt) {
          const c = finished.result.counters;
          const done: PrizeTry = {
            ...attempt,
            run: {
              points: finished.result.points,
              ticks: finished.result.ticks,
              distanceM: finished.result.distanceM,
              nearMisses: c.nearMisses,
              snowflakes: c.snowflakes,
              obstacles: c.spikes + c.boulders + c.owls + c.crevasses,
              logHex: finished.logHex,
            },
          };
          attemptRef.current = done;
          void device.storage.set(PRIZE_TRY_KEY, JSON.stringify(done));
          setSnap(next);
          setTip(null);
          setMode("over");
          setPrize({ kind: "over", attempt: done });
          return;
        }
        lastGhostRef.current = finished.ghost;
        const isBest = finished.result.points > best;
        if (isBest) {
          setBest(finished.result.points);
          void device.storage.set(PRACTICE_BEST_KEY, String(finished.result.points));
        }
        // The ghost is the best run that can still be replayed, so "Race your best" means it.
        if (isBest || finished.result.points > (ghostRef.current?.points ?? 0)) {
          setGhost(finished.ghost);
          void device.storage.set(PRACTICE_GHOST_KEY, JSON.stringify(finished.ghost));
        }
        setNewBest(isBest);
        const today = dayOf(Date.now());
        const isDaily = kindRef.current === "daily";
        if (isDaily) {
          const { record, improved } = recordDaily(dailyRef.current, today, finished.result, finished.ghost);
          setDaily(record);
          setDailyImproved(improved);
          void device.storage.set(DAILY_KEY, JSON.stringify(record));
        }
        setShareNote(null);
        const saved = rememberRun(runsRef.current, {
          points: finished.result.points,
          week: run.week,
          name: isDaily ? `Daily #${dailyNumber(today)}` : next.modifierName,
          distanceM: next.distanceM,
          kind: isDaily ? "daily" : "practice",
          at: overAtRef.current,
        });
        setLastRunAt(overAtRef.current);
        setRuns(saved);
        void device.storage.set(RUNS_KEY, JSON.stringify(saved));
        setTip(null);
        setMode("over");
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
    // handleEvents and checkTips only read refs, so the loop need not restart when they change.
  }, [mode, best, device]);

  // Keep the snowy trail and a running Lofi visible on the start screen.
  useEffect(() => {
    if (mode !== "start") return;
    let frame = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      sceneRef.current?.paintPreview(now);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [mode]);

  // On game over, keep painting the last frame so Lofi sits in the snow.
  useEffect(() => {
    if (mode !== "over") return;
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const run = runRef.current;
      const scene = sceneRef.current;
      const last = snapRef.current;
      if (run && scene && last) scene.paint(run, last, null, ghostRunRef.current);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [mode]);

  useEffect(() => {
    setCardReady(false);
    if (mode !== "over") return;
    const timer = window.setTimeout(() => setCardReady(true), sceneRef.current?.crashMs() ?? 0);
    return () => window.clearTimeout(timer);
  }, [mode]);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const bestRef = useRef(best);
  bestRef.current = best;
  snapRef.current = snap;
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  const overlayOpenRef = useRef(false);
  overlayOpenRef.current = boardOpen || settingsOpen || prize !== null;

  function beginRun(seed?: bigint, nextKind: RunKind = "practice", friend?: PracticeGhost, attempt?: PrizeTry) {
    if (!artReadyRef.current) {
      // The first request wins: a stray key must not replace a prize try that was already started.
      if (waitingRunRef.current) return;
      waitingRunRef.current = () => beginRunRef.current(seed, nextKind, friend, attempt);
      setWaiting(true);
      // Sound may only be unlocked by the tap itself.
      audioRef.current?.unlock();
      return;
    }
    attemptRef.current = attempt ?? null;
    overAtRef.current = 0;
    passedBestRef.current = false;
    freezeUntilRef.current = 0;
    racingRef.current = Boolean(friend);
    setRacing(Boolean(friend));
    kindRef.current = nextKind;
    setKind(nextKind);
    setShareNote(null);
    queueRef.current.reset();
    pausedRef.current = false;
    countdownUntilRef.current = 0;
    setPaused(false);
    setCountdown(0);
    setTip(null);
    setPops([]);
    const wanted = seed ?? seedFromLocation();
    const current = runRef.current;
    const reuse =
      !attempt &&
      current !== null &&
      current.sim.state.alive &&
      current.sim.state.tick === 0 &&
      (wanted === undefined || current.seed === wanted);
    const run = attempt
      ? startPrize(BigInt(attempt.seed), attempt.modifier, rulesOf(attempt), attempt.ranked?.objective ?? undefined)
      : reuse
        ? current
        : startPractice(bestRef.current, wanted);
    runRef.current = run;
    prevPosRef.current = { x: run.sim.state.x, y: run.sim.state.y };
    // On the daily climb, race today's best try; otherwise the best run if it was on this course.
    const todays = dailyRef.current;
    const saved =
      friend ??
      (nextKind === "daily" && todays && todays.day === dayOf(Date.now()) && todays.ghost ? todays.ghost : ghostRef.current);
    ghostRunRef.current = !attempt && saved && saved.seed === run.seed.toString() ? GhostRunner.from(saved) : null;
    sceneRef.current?.setGhostLabel(friend ? "FRIEND" : "BEST");
    if (DEMO) setPops([DEMO_POP]);
    setSnap(snapshotOf(run));
    setBoardOpen(false);
    setSettingsOpen(false);
    setMode("play");
    const audio = audioRef.current;
    audio?.unlock();
    audio?.startMusic();
    // Ignore the same click that pressed Play / Run again so it does not jump into the first snowball.
    const scene = sceneRef.current;
    if (scene) scene.input.enabled = false;
    window.setTimeout(() => {
      if (sceneRef.current && countdownUntilRef.current === 0) sceneRef.current.input.enabled = true;
    }, RESTART_GUARD_MS);
    haptic("select");
  }

  function beginDaily() {
    beginRun(dailySeed(dayOf(Date.now())), "daily");
  }

  /** Race the friend's ghost on their course. On today's daily course, the try counts as a daily try. */
  function beginRace() {
    if (!rival) return;
    const seed = BigInt(rival.ghost.seed);
    beginRun(seed, seed === dailySeed(dayOf(Date.now())) ? "daily" : "practice", rival.ghost);
  }

  /** Run again on the same kind of course. Too soon after the crash, a stray tap does nothing. */
  function restart() {
    // Every prize try is started on chain, so none begins from a key or a tap.
    if (kindRef.current === "prize") return;
    if (modeRef.current === "over" && Date.now() - overAtRef.current < RESTART_GUARD_MS) return;
    if (racingRef.current) beginRace();
    else if (kindRef.current === "daily") beginDaily();
    else beginRun();
  }

  /** Back to the start screen, with the week's practice course again. */
  function leavePrizeRun() {
    if (kindRef.current !== "prize") return;
    attemptRef.current = null;
    kindRef.current = "practice";
    setKind("practice");
    runRef.current = null;
    ghostRunRef.current = null;
    overAtRef.current = 0;
    setSnap(null);
    setMode("start");
  }

  function openBoard(tab: BoardTab) {
    setBoardTab(tab);
    setBoardOpen(true);
  }

  /** From the leaderboard, which can also be open after a run: go by the start screen. */
  function onRankedOpen() {
    if (modeRef.current === "over") {
      kindRef.current = "prize";
      leavePrizeRun();
    }
    setPrize({ kind: "ranked" });
  }

  function onPrizeScreen(next: PrizeScreen) {
    leavePrizeRun();
    setPrize(next);
  }

  function raceBest() {
    const saved = ghostRef.current;
    if (!saved || !GhostRunner.from(saved)) return;
    beginRun(BigInt(saved.seed));
  }

  function pause() {
    if (modeRef.current !== "play" || pausedRef.current) return;
    if (!runRef.current?.sim.state.alive) return;
    pausedRef.current = true;
    countdownUntilRef.current = 0;
    setCountdown(0);
    setPaused(true);
    queueRef.current.reset();
    audioRef.current?.duck(true);
  }

  function resume() {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    setSettingsOpen(false);
    queueRef.current.reset();
    countdownUntilRef.current = performance.now() + COUNTDOWN_MS;
    setCountdown(3);
    if (sceneRef.current) sceneRef.current.input.enabled = false;
    audioRef.current?.duck(false);
  }

  const beginRunRef = useRef(beginRun);
  beginRunRef.current = beginRun;
  const restartRef = useRef(restart);
  restartRef.current = restart;
  const beginRaceRef = useRef(beginRace);
  beginRaceRef.current = beginRace;
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  const resumeRef = useRef(resume);
  resumeRef.current = resume;

  // A hidden tab or a switch to another window pauses the run, so coming back
  // never drops you into a crash.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") pauseRef.current();
    };
    const onBlur = () => pauseRef.current();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const current = modeRef.current;
      if (overlayOpenRef.current) {
        if (event.code === "Escape") {
          setBoardOpen(false);
          setSettingsOpen(false);
          // An unsaved score is only left on purpose, with its own button.
          setPrize((open) => (open?.kind === "over" ? open : null));
        }
        return;
      }
      if (current === "over") {
        if (event.code === "Space" || event.code === "Enter" || event.code === "ArrowUp" || event.code === "KeyR") {
          event.preventDefault();
          restartRef.current();
        }
        return;
      }
      if (current === "start" && (event.code === "Space" || event.code === "Enter")) {
        event.preventDefault();
        if (RACE_CODE && rival) beginRaceRef.current();
        else if (DAILY_LAUNCH) beginRunRef.current(dailySeed(dayOf(Date.now())), "daily");
        else beginRunRef.current();
        return;
      }
      if (current !== "play") return;
      if (pausedRef.current) {
        if (event.code === "Space" || event.code === "Enter" || event.code === "Escape" || event.code === "KeyP") {
          event.preventDefault();
          resumeRef.current();
        }
        return;
      }
      if (event.code === "Escape" || event.code === "KeyP") {
        event.preventDefault();
        pauseRef.current();
        return;
      }
      // R throws the run away and starts the same kind again at once.
      if (event.code === "KeyR") {
        event.preventDefault();
        restartRef.current();
        return;
      }
      if (countdownUntilRef.current > 0) {
        if (event.code === "Space" || event.code === "ArrowUp" || event.code === "ArrowDown") event.preventDefault();
        return;
      }
      if (event.code === "Space" || event.code === "ArrowUp") {
        event.preventDefault();
        queueRef.current.pressJump();
      } else if (event.code === "ArrowDown") {
        event.preventDefault();
        queueRef.current.pressDuck();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (modeRef.current !== "play") return;
      if (event.code === "Space" || event.code === "ArrowUp") queueRef.current.releaseJump();
      else if (event.code === "ArrowDown") queueRef.current.releaseDuck();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, []);

  // After a crash, a tap anywhere that is not a button runs again.
  useEffect(() => {
    if (mode !== "over") return;
    const onDown = (event: PointerEvent) => {
      if (overlayOpenRef.current) return;
      if (event.button !== undefined && event.button > 0) return;
      const target = event.target as Element | null;
      if (target?.closest?.(NOT_A_RESTART)) return;
      restartRef.current();
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [mode]);

  function noteShare(result: "shared" | "copied" | "failed") {
    const note = result === "copied" ? t("gridCopied") : result === "failed" ? t("shareFailed") : null;
    setShareNote(note);
    if (note) window.setTimeout(() => setShareNote((cur) => (cur === note ? null : cur)), SHARE_NOTE_MS);
  }

  async function onShareDaily() {
    const record = dailyRef.current;
    if (!record) return;
    const url = record.ghost
      ? raceUrl(window.location.origin, record.ghost, { daily: true })
      : `${window.location.origin}/?daily`;
    noteShare(await shareDaily({ grid: shareGrid(record), url, share: device.share.bind(device) }));
  }

  async function onShare() {
    if (!snap) return;
    // The link is this run: whoever opens it races this ghost on this course.
    const last = lastGhostRef.current;
    const url = last ? raceUrl(window.location.origin, last) : window.location.origin;
    noteShare(await sharePractice({ points: snap.points, url, share: device.share.bind(device) }));
  }

  const playing = mode === "play" && !paused && countdown === 0;
  const showGame = mode === "play" || mode === "over" || mode === "start";
  const weekRuns = runs.filter((run) => run.week === (snap?.week ?? 0));
  const rank = mode !== "over" || weekRuns.length === 0 ? null : liveRank(weekRuns, snap?.week ?? 0, snap?.points ?? 0);
  const canRace = ghost !== null && ghost.points > 0 && GhostRunner.from(ghost) !== null;
  const hud = snap ? (
    <Hud
      snap={snap}
      best={kind === "prize" ? (attemptRef.current?.toBeat ?? 0) : best}
      practice={kind !== "prize"}
      prize={kind === "prize" && attemptRef.current ? {
        title: attemptRef.current.title,
        toBeat: attemptRef.current.toBeat,
        ranked: attemptRef.current.ranked !== undefined,
      } : null}
      showHint={playing && runRef.current !== null && runRef.current.jumpCount < 5 && tip === null}
      touch={touch}
      pops={mode === "play" || (DEMO && mode === "start") ? pops : []}
      combo={mode === "play" ? snap.nearStreak : 0}
      tip={playing ? tip : null}
      flashPoints={mode === "play" && flashPoints}
      onPause={playing ? pause : undefined}
    />
  ) : null;

  const holdButton = (label: string, sub: string | null, press: () => void, release: () => void, aria?: string) => (
    <button
      type="button"
      className="control-btn"
      onPointerDown={(e) => {
        e.preventDefault();
        press();
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        release();
      }}
      onPointerLeave={release}
      onPointerCancel={release}
      aria-label={aria ?? label}
    >
      <span className="control-main">{label}</span>
      {sub ? <span className="control-sub">{sub}</span> : null}
    </button>
  );

  return (
    <GameShell
      offline={offline}
      highContrast={settings.highContrast}
      connect={<WalletButton />}
      overlay={
        <>
          {mode === "start" || mode === "play" || mode === "over" ? hud : null}
          {waiting ? <LoadingCard loaded={artLoaded} /> : null}
          {mode === "start" && !waiting && !boardOpen && !settingsOpen && !prize ? (
            <StartScreen
              onPlay={() => beginRun()}
              onDaily={beginDaily}
              dailyFirst={DAILY_LAUNCH}
              dailyNumber={dailyNumber(dayOf(Date.now()))}
              dailyBest={daily?.points ?? null}
              best={best}
              rival={rival ? { points: rival.points, distanceM: rival.distanceM } : null}
              onRace={beginRace}
              raceBroken={RACE_CODE !== null && rival === null}
              onSettings={() => setSettingsOpen(true)}
              onBoard={() => openBoard("week")}
              onRanked={HAS_PRIZES ? () => setPrize({ kind: "ranked" }) : undefined}
              onPrizes={HAS_PRIZES ? () => setPrize({ kind: "list" }) : undefined}
            />
          ) : null}
          {prize && (prize.kind !== "over" || mode !== "over" || cardReady) ? (
            <PrizeBoundary offline={offline} onClose={() => setPrize(null)}>
              <Suspense fallback={null}>
                <PrizeLayer
                  screen={prize}
                  onScreen={onPrizeScreen}
                  onClose={() => setPrize(null)}
                  onStart={(attempt) => {
                    setPrize(null);
                    beginRun(BigInt(attempt.seed), "prize", undefined, attempt);
                  }}
                  onSettled={() => void device.storage.set(PRIZE_TRY_KEY, "")}
                  share={device.share.bind(device)}
                  openExternal={device.openExternal.bind(device)}
                  still={settings.reduceMotion}
                />
              </Suspense>
            </PrizeBoundary>
          ) : null}
          {mode === "play" && paused && !settingsOpen ? (
            <PauseCard
              onResume={resume}
              onSettings={() => setSettingsOpen(true)}
              touch={touch}
              note={kind === "prize" ? t(attemptRef.current?.ranked ? "rankedPauseNote" : "prizePauseNote") : null}
            />
          ) : null}
          {mode === "play" && countdown > 0 ? <Countdown value={countdown} /> : null}
          {mode === "over" && kind !== "prize" && cardReady && snap && !settingsOpen ? (
            <RunOver
              snap={snap}
              best={best}
              newBest={newBest}
              rank={rank}
              // The place on this card is among this device's runs, so show those.
              onBoard={() => openBoard("mine")}
              still={settings.reduceMotion}
              onAgain={restart}
              onRace={canRace && kind === "practice" && !racing ? raceBest : undefined}
              touch={touch}
              onShare={() => void onShare()}
              daily={
                kind === "daily" && daily
                  ? { number: dailyNumber(daily.day), best: daily.points, tries: daily.tries, improved: dailyImproved }
                  : null
              }
              onDaily={kind === "practice" ? beginDaily : undefined}
              onPractice={kind === "daily" ? () => beginRun() : undefined}
              onShareDaily={() => void onShareDaily()}
              shareNote={shareNote}
              race={racing && rival ? { rivalPoints: rival.points } : null}
            />
          ) : null}
          {settingsOpen ? (
            <Settings settings={settings} onChange={changeSettings} onClose={() => setSettingsOpen(false)} />
          ) : null}
          {boardOpen ? (
            <Board
              start={boardTab}
              title={snap?.modifierName ?? "Practice"}
              week={snap?.week ?? 0}
              rows={weekBoard(runs, snap?.week ?? 0, lastRunAt)}
              live={
                !HAS_PRIZES ? undefined : offline ? (
                  <p className="prize-quiet prize-waiting">{t("prizeOffline")}</p>
                ) : (
                  <PrizeBoundary offline={false} inline>
                    <Suspense fallback={<p className="prize-quiet prize-waiting">{t("prizeLoading")}</p>}>
                      <LiveBoard
                        onPlay={() => {
                          setBoardOpen(false);
                          onRankedOpen();
                        }}
                      />
                    </Suspense>
                  </PrizeBoundary>
                )
              }
              onClose={() => setBoardOpen(false)}
            />
          ) : null}
        </>
      }
      controls={
        touch && playing ? (
          <>
            {holdButton(
              "JUMP",
              "hold = higher",
              () => queueRef.current.pressJump(),
              () => queueRef.current.releaseJump(),
              "JUMP (hold = higher)",
            )}
            {holdButton(
              "DUCK",
              null,
              () => queueRef.current.pressDuck(),
              () => queueRef.current.releaseDuck(),
            )}
          </>
        ) : null
      }
    >
      <div
        ref={stageRef}
        className="phaser-host"
        hidden={!showGame}
        onContextMenu={(event) => event.preventDefault()}
      />
    </GameShell>
  );
}
