/**
 * Everything about challenge mode that needs a wallet or the server. Loaded only
 * when a player opens it, so the free trial stays small and works offline.
 */
import { api } from "@lofi/server/api";
import { joinRound, startRun, submitRun, type ChainEvent } from "@lofi/sdk";
import { fromHex } from "@lofi/sim";
import type { Transaction } from "@mysten/sui/transactions";
import { useDAppKit, useWalletConnection } from "@mysten/dapp-kit-react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Device } from "../device/types.js";
import { t } from "../i18n/index.js";
import { PrizeOver, type SavedPlace } from "../screens/PrizeOver.js";
import { Rounds, roundTitle } from "../screens/Rounds.js";
import { RoundView } from "../screens/RoundView.js";
import { WalletChoices } from "../screens/WalletChoices.js";
import { Server } from "./convex.js";
import { sendProblem, type PrizeRun, type SendProblem } from "./prizeRun.js";
import { sendPrize } from "./send.js";

export type PrizeScreen = { kind: "home" } | { kind: "round"; id: string } | { kind: "over"; attempt: PrizeRun };

export interface PrizeLayerProps {
  screen: PrizeScreen;
  onScreen: (screen: PrizeScreen) => void;
  onClose: () => void;
  /** The run has started on chain: play it now. */
  onStart: (attempt: PrizeRun) => void;
  /** The finished run is saved, or can no longer be. */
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
  closed: "roundJoinClosed",
  joined: "roundJoinedAlready",
  runs: "roundNoRuns",
  barred: "prizeBarred",
  late: "prizeSaveLate",
  paused: "roundPaused",
  failed: "prizeErrFailed",
};

const FAUCET = "https://faucet.sui.io";

function Layer(props: PrizeLayerProps) {
  const { screen } = props;
  const kit = useDAppKit();
  const connection = useWalletConnection();
  const me = connection.isConnected ? connection.account.address : null;
  const config = useQuery(api.rounds.config);
  const refresh = useAction(api.indexer.refresh);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SendProblem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPlace | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    setProblem(null);
    setNote(null);
  }, [screen]);
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  const player = me ? { player: me } : {};
  const openId = screen.kind === "round" ? screen.id : screen.kind === "over" ? screen.attempt.round : null;
  const rounds = useQuery(api.rounds.now, screen.kind === "home" ? player : "skip");
  const detail = useQuery(api.rounds.get, openId ? { id: openId, ...player } : "skip");
  const past = useQuery(api.rounds.past, screen.kind === "round" && detail ? { kind: detail.kind, ...player } : "skip");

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

  /** Pays the entry fee first when the player is new to the round. One approval either way. */
  async function play(join: boolean) {
    if (!config || !detail || !me) return;
    const tx = join ? joinRound(config, detail.id, BigInt(detail.feeMist)) : startRun(config, detail.id);
    const events = await send(tx);
    const started = events?.find((e) => e.kind === "started");
    if (!started) return;
    props.onStart({
      round: detail.id,
      title: roundTitle(detail.kind),
      attemptId: started.attemptId,
      player: me,
      seed: started.seed,
      modifier: detail.modifier,
      params: detail.params,
      startedMs: Date.now(),
      endMs: detail.endMs,
      toBeat: detail.rows[0]?.points ?? null,
    });
  }

  async function save(attempt: PrizeRun) {
    const run = attempt.run;
    if (!config || !run) return;
    const before = detail?.rows.find((row) => row.player === attempt.player)?.points ?? -1;
    const claim = { round: attempt.round, attemptId: attempt.attemptId, log: fromHex(run.logHex), points: run.points, ticks: run.ticks };
    const events = await send(submitRun(config, claim));
    const done = events?.find((e) => e.kind === "saved");
    if (!done) return;
    setSaved({ rank: done.rank, better: run.points > before });
    props.onSettled();
  }

  async function share() {
    if (!detail) return;
    const url = `${window.location.origin}/?challenge=${detail.id}`;
    const result = await props.share({ title: roundTitle(detail.kind), text: t("prizeBody"), url });
    setNote(result === "copied" ? t("copied") : result === "failed" ? t("shareFailed") : null);
  }

  const connect = <ConnectHere label={t(screen.kind === "over" ? "prizeConnectSave" : "prizeConnect")} />;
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
    const back: PrizeScreen = { kind: "round", id: screen.attempt.round };
    return (
      <>
        <PrizeOver
          attempt={screen.attempt}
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

  const title = screen.kind === "home" ? t("prizeTitle") : detail ? roundTitle(detail.kind) : t("prizeTitle");
  return (
    <div className="board-overlay">
      <div className="board-evening" aria-hidden="true" />
      <section className="panel board-panel prize-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="board-head">
          <div>
            <h2>{title}</h2>
            {screen.kind === "home" ? (
              <p className="prize-quiet">{t("prizeBody")}</p>
            ) : (
              <button type="button" className="prize-back" onClick={() => props.onScreen({ kind: "home" })}>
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
        {screen.kind === "home" ? (
          <Rounds rounds={rounds} now={now} onOpen={(id) => props.onScreen({ kind: "round", id })} />
        ) : detail ? (
          <RoundView
            key={detail.id}
            r={detail}
            past={past}
            testFee={config?.testPrice ?? true}
            me={me}
            now={now}
            busy={busy || !config}
            onJoin={() => void play(true)}
            onPlay={() => void play(false)}
            onOpen={(id) => props.onScreen({ kind: "round", id })}
            onShare={() => void share()}
            connect={connect}
          />
        ) : (
          <p className="prize-quiet prize-waiting">{t(detail === null ? "prizeMissing" : "prizeLoading")}</p>
        )}
        {me ? <BoardName key={me} address={me} /> : null}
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
function ConnectHere(props: { label: string }): ReactNode {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="prize-connect">
      <WalletChoices />
    </div>
  ) : (
    <button type="button" className="primary-btn" onClick={() => setOpen(true)}>
      {props.label}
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
