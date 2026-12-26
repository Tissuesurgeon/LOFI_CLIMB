/**
 * Everything about prize challenges and ranked runs that needs a wallet or the
 * server. Loaded only when a player opens it, so practice stays small and works offline.
 */
import { api } from "@lofi/server/api";
import {
  cancelChallenge,
  createChallenge,
  RANKED_LIMITS,
  startRanked,
  startTry,
  submitRun,
  submitTry,
  type ChainEvent,
  type NewChallenge,
} from "@lofi/sdk";
import { fromHex, weekOf } from "@lofi/sim";
import type { Transaction } from "@mysten/sui/transactions";
import { useDAppKit, useWalletConnection } from "@mysten/dapp-kit-react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Device } from "../device/types.js";
import { t } from "../i18n/index.js";
import { ChallengeView } from "../screens/ChallengeView.js";
import { Challenges, type ListTab } from "../screens/Challenges.js";
import { CreateChallenge } from "../screens/CreateChallenge.js";
import { PrizeOver, type SavedPlace } from "../screens/PrizeOver.js";
import { RankedView } from "../screens/RankedView.js";
import { WalletChoices } from "../screens/WalletChoices.js";
import { Server } from "./convex.js";
import { metObjective, rankedTry, sendProblem, type PrizeTry, type SendProblem } from "./prizeRun.js";
import { readWeek, sendPrize } from "./send.js";

export type PrizeScreen = { kind: "ranked" } | { kind: "list" } | { kind: "create" } | { kind: "challenge"; id: string } | { kind: "over"; attempt: PrizeTry };

export interface PrizeLayerProps {
  screen: PrizeScreen;
  onScreen: (screen: PrizeScreen) => void;
  onClose: () => void;
  /** The try has started on chain: play it now. */
  onStart: (attempt: PrizeTry) => void;
  /** The finished try is saved, or can no longer be. */
  onSettled: () => void;
  share: Device["share"];
  openExternal: Device["openExternal"];
  still: boolean;
}

export default function PrizeLayer(props: PrizeLayerProps) {
  return (
    <Server>
      <Layer {...props} />
    </Server>
  );
}

const PROBLEM: Record<SendProblem, Parameters<typeof t>[0]> = {
  rejected: "prizeErrRejected",
  funds: "prizeErrFunds",
  over: "prizeErrOver",
  tries: "prizeNoTries",
  barred: "prizeBarred",
  late: "prizeSaveLate",
  own: "prizeOwn",
  failed: "prizeErrFailed",
};

const FAUCET = "https://faucet.sui.io";

function Layer(props: PrizeLayerProps) {
  const { screen } = props;
  const kit = useDAppKit();
  const connection = useWalletConnection();
  const me = connection.isConnected ? connection.account.address : null;
  const config = useQuery(api.challenges.config);
  const refresh = useAction(api.indexer.refresh);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SendProblem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPlace | null>(null);
  const [tab, setTab] = useState<ListTab>("open");
  const [now, setNow] = useState(() => Date.now());
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    setProblem(null);
    setNote(null);
  }, [screen.kind]);
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  const openId = screen.kind === "challenge" ? screen.id : screen.kind === "over" ? screen.attempt.challenge || null : null;
  const rows = useQuery(api.challenges.list, screen.kind === "list" ? { tab } : "skip");
  const detail = useQuery(api.challenges.get, openId ? { id: openId, ...(me ? { player: me } : {}) } : "skip");

  const overRanked = screen.kind === "over" ? screen.attempt.ranked : undefined;
  const week = overRanked?.week ?? weekOf(now);
  const ranked = useQuery(
    api.ranked.board,
    screen.kind === "ranked" || overRanked ? { week, ...(me ? { player: me } : {}) } : "skip",
  );

  const finished = screen.kind === "over" ? screen.attempt : null;
  const bonus = useMemo(() => (finished && metObjective(finished) ? RANKED_LIMITS.objectiveBonus : 0), [finished]);

  /** Asks the wallet. Returns the events, or null after showing what went wrong. */
  async function send(tx: Transaction): Promise<ChainEvent[] | null> {
    if (!config || busy) return null;
    setBusy(true);
    setProblem(null);
    try {
      return await sendPrize(kit, config, tx, (digest) => refresh({ digest }));
    } catch (error) {
      setProblem(sendProblem(error));
      return null;
    } finally {
      setBusy(false);
      setNow(Date.now());
    }
  }

  async function create(next: NewChallenge) {
    if (!config) return;
    const events = await send(createChallenge(config, next));
    const made = events?.find((e) => e.kind === "created");
    if (made) props.onScreen({ kind: "challenge", id: made.challenge });
  }

  async function play() {
    if (!config || !detail || !me) return;
    const events = await send(startTry(config, detail.id));
    const started = events?.find((e) => e.kind === "started");
    if (!started) return;
    props.onStart({
      challenge: detail.id,
      title: detail.title || t("prizeUntitled"),
      tryId: started.tryId,
      player: me,
      seed: started.seed,
      modifier: detail.modifier,
      params: detail.params,
      startedMs: Date.now(),
      endMs: detail.endMs,
      toBeat: detail.rows[0]?.points ?? null,
    });
  }

  async function playRanked() {
    if (!config) return;
    const events = await send(startRanked(config));
    const started = events?.find((e) => e.kind === "rankedStarted");
    if (!started) return;
    // The week's first run draws the rules, so they come with it.
    let objective = events?.find((e) => e.kind === "week")?.objective;
    if (objective === undefined && started.week === week) objective = ranked?.rules?.objective;
    if (objective === undefined) {
      const read = await readWeek(config).catch(() => null);
      if (read?.week === started.week) objective = read.objective;
    }
    // A wrong guess would make an honest run a false claim, so an unknown objective stays unknown.
    const toBeat = started.week === week ? (ranked?.rows[0]?.score ?? null) : null;
    props.onStart(rankedTry(started, objective ?? null, t("rankedTitle"), toBeat, Date.now()));
  }

  async function saveRanked(attempt: PrizeTry) {
    const run = attempt.run;
    if (!config || !run) return;
    const before = ranked?.mine?.score ?? -1;
    const objectiveMet = metObjective(attempt);
    const claim = { run: attempt.tryId, log: fromHex(run.logHex), points: run.points, ticks: run.ticks, objectiveMet };
    const events = await send(submitRun(config, claim));
    const done = events?.find((e) => e.kind === "rankedSaved");
    if (!done) return;
    setSaved({ rank: done.rank, better: done.score > before, uncounted: !done.credited });
    props.onSettled();
  }

  async function save(attempt: PrizeTry) {
    const run = attempt.run;
    if (!config || !run) return;
    if (attempt.ranked) return saveRanked(attempt);
    const before = detail?.rows.find((row) => row.player === attempt.player)?.points ?? -1;
    const claim = { challenge: attempt.challenge, tryId: attempt.tryId, log: fromHex(run.logHex), points: run.points, ticks: run.ticks };
    const events = await send(submitTry(config, claim));
    const done = events?.find((e) => e.kind === "submitted");
    if (!done) return;
    setSaved({ rank: done.rank, better: run.points > before });
    props.onSettled();
  }

  async function share() {
    if (!detail) return;
    const url = `${window.location.origin}/?challenge=${detail.id}`;
    const result = await props.share({ title: detail.title || t("prizeTitle"), text: t("prizeBody"), url });
    setNote(result === "copied" ? t("copied") : result === "failed" ? t("shareFailed") : null);
  }

  const connect = <ConnectHere />;
  const trouble = problem ? (
    <div className="prize-error" role="alert">
      <p>{t(PROBLEM[problem])}</p>
      {problem === "funds" ? (
        <button type="button" className="link-btn" onClick={() => props.openExternal(FAUCET)}>
          {t("prizeFaucet")}
        </button>
      ) : null}
    </div>
  ) : null;

  if (screen.kind === "over") {
    const back: PrizeScreen = overRanked ? { kind: "ranked" } : { kind: "challenge", id: screen.attempt.challenge };
    return (
      <>
        <PrizeOver
          attempt={screen.attempt}
          bonus={bonus}
          me={me}
          now={now}
          busy={busy || !config}
          saved={saved}
          still={props.still}
          onSave={() => void save(screen.attempt)}
          onSee={() => {
            props.onSettled();
            props.onScreen(back);
          }}
          onDrop={() => {
            if (!window.confirm(t("prizeDropSure"))) return;
            props.onSettled();
            props.onScreen(back);
          }}
          connect={connect}
        />
        {trouble ? <div className="prize-toast">{trouble}</div> : null}
      </>
    );
  }

  const title =
    screen.kind === "ranked" ? t("rankedTitle") : screen.kind === "list" ? t("prizeTitle") : screen.kind === "create" ? t("prizeCreate") : detail?.title || t("prizeUntitled");
  return (
    <div className="board-overlay">
      <div className="board-evening" aria-hidden="true" />
      <section className="panel board-panel prize-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="board-head">
          <div>
            <h2>{title}</h2>
            {screen.kind === "list" || screen.kind === "ranked" ? (
              <p className="prize-quiet">{t(screen.kind === "list" ? "prizeBody" : "rankedBody")}</p>
            ) : (
              <button type="button" className="prize-back" onClick={() => props.onScreen({ kind: "list" })}>
                ‹ {t("prizeBack")}
              </button>
            )}
          </div>
          <button ref={closeRef} type="button" className="icon-btn" onClick={props.onClose} aria-label={t("close")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        {screen.kind === "ranked" ? (
          <>
            <RankedView board={ranked} me={me} now={now} busy={busy || !config} onPlay={() => void playRanked()} connect={connect} />
            {me ? <BoardName key={me} address={me} /> : null}
          </>
        ) : null}
        {screen.kind === "list" ? (
          <>
            <Challenges
              tab={tab}
              onTab={setTab}
              rows={rows}
              now={now}
              onOpen={(id) => props.onScreen({ kind: "challenge", id })}
              onCreate={() => props.onScreen({ kind: "create" })}
            />
            {me ? <BoardName key={me} address={me} /> : null}
          </>
        ) : null}
        {screen.kind === "create" ? (
          <CreateChallenge me={me} busy={busy || !config} connect={connect} onSend={(next) => void create(next)} />
        ) : null}
        {screen.kind === "challenge" ? (
          detail ? (
            <ChallengeView
              c={detail}
              me={me}
              now={now}
              busy={busy || !config}
              onPlay={() => void play()}
              onShare={() => void share()}
              onCancel={() => config && void send(cancelChallenge(config, detail.id))}
              connect={connect}
            />
          ) : (
            <p className="prize-quiet prize-waiting">{detail === null ? t("prizeMissing") : t("prizeLoading")}</p>
          )
        ) : null}
        {trouble}
        {note ? (
          <p className="prize-quiet" role="status">
            {note}
          </p>
        ) : null}
      </section>
    </div>
  );
}

/** A connect button that opens the wallet list in place, since the panel covers the one in the corner. */
function ConnectHere(): ReactNode {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="prize-connect">
      <WalletChoices />
    </div>
  ) : (
    <button type="button" className="primary-btn" onClick={() => setOpen(true)}>
      {t("prizeConnect")}
    </button>
  );
}

const TOKEN_KEY = "lofi-jump.session.v1";
const NAME_PROBLEM = { bad: "prizeNameBad", taken: "prizeNameTaken", "slow-down": "prizeNameSlow", failed: "prizeErrFailed" } as const;

/** Pick the name that boards show instead of the wallet address. Needs one signed message a week. */
function BoardName(props: { address: string }) {
  const kit = useDAppKit();
  const name = useQuery(api.auth.nameFor, { address: props.address });
  const begin = useAction(api.auth.begin);
  const finish = useAction(api.auth.finish);
  const setName = useMutation(api.auth.setName);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<keyof typeof NAME_PROBLEM | null>(null);
  const key = `${TOKEN_KEY}.${props.address}`;

  async function signIn(): Promise<string | null> {
    const { nonce, message } = await begin({ address: props.address });
    const { signature } = await kit.signPersonalMessage({ message: new TextEncoder().encode(message) });
    const session = await finish({ nonce, signature });
    if (session) localStorage.setItem(key, session.token);
    return session?.token ?? null;
  }

  async function save() {
    if (text === null || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const old = localStorage.getItem(key);
      let result = old ? await setName({ token: old, name: text }) : ("signed-out" as const);
      if (result === "signed-out") {
        const token = await signIn();
        result = token ? await setName({ token, name: text }) : "signed-out";
      }
      if (result === "ok") setText(null);
      else setProblem(result === "signed-out" ? "failed" : result);
    } catch {
      setProblem("failed");
    } finally {
      setBusy(false);
    }
  }

  if (name === undefined) return null;
  if (text === null) {
    return (
      <p className="prize-name">
        {name ? `${t("prizeName")}: ${name}` : null}
        <button type="button" className="link-btn" onClick={() => setText(name ?? "")}>
          {t(name ? "prizeNameChange" : "prizeNamePick")}
        </button>
      </p>
    );
  }
  return (
    <form
      className="prize-name-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="field" htmlFor="board-name">
        <span>{t("prizeName")}</span>
        <input id="board-name" value={text} maxLength={16} autoComplete="off" autoFocus onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="submit" className="secondary-btn" disabled={busy}>
        {busy ? t("prizeApprove") : t("prizeNameSave")}
      </button>
      <p className={problem ? "prize-error" : "prize-quiet"} role={problem ? "alert" : undefined}>
        {t(problem ? NAME_PROBLEM[problem] : "prizeNameNote")}
      </p>
    </form>
  );
}
