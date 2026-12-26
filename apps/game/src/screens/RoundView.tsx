import { payout } from "@lofi/sdk";
import { MODIFIERS } from "@lofi/sim";
import { shortAddress } from "../chain/connect.js";
import { formatScore } from "../game/practice.js";
import { leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { entryOf, phaseOf, type Entry } from "../prize/prizeRun.js";
import { dateText, playersText, prizeMist, suiText, whenText, winnersText, type RoundSummary } from "./Rounds.js";
import { Icon, Stat } from "./ui.js";

export interface RoundDetail extends RoundSummary {
  params: number[];
  paid: { player: string; mist: string }[] | null;
  treasuryMist: string | null;
  rows: { player: string; name: string | null; points: number; verdict: "true" | "false" | null }[];
}

const BLOCK_TEXT: Partial<Record<Entry, Parameters<typeof t>[0]>> = {
  "join-closed": "roundJoinClosed",
  barred: "prizeBarred",
  "no-runs": "roundNoRuns",
  "ends-soon": "prizeEndsSoon",
};

const VERDICT = { true: "prizeChecked", false: "prizeWrong" } as const;

/** Places, scores and what each place gets. Shared by the round's page and the leaderboard. */
export function RoundBoard(props: { r: RoundDetail; me: string | null; now: number }) {
  const { r, me } = props;
  const phase = phaseOf(r, props.now);
  // Until it is paid, what each place would get if the round ended with these players.
  const scored = phase === "open" ? r.players : r.rows.filter((row) => row.verdict !== "false").length;
  const expected = payout(BigInt(r.feeMist), r.players, scored)?.places ?? [];
  const shown = phase === "refunded" ? [] : expected;
  const lines = Math.max(r.rows.length, phase === "open" || phase === "checking" ? shown.length : 0);
  if (lines === 0) return <p className="prize-quiet">{t(phase === "open" ? "prizeNobody" : "roundNoScores")}</p>;
  return (
    <ol className="board-list prize-board">
      {Array.from({ length: lines }, (_, i) => {
        const row = r.rows[i];
        const mine = row !== undefined && row.player === me;
        const won = phase === "paid" ? r.paid?.find((p) => p.player === row?.player)?.mist : shown[i];
        const mark = t(row?.verdict ? VERDICT[row.verdict] : "prizeWaiting");
        return (
          <li key={row?.player ?? `empty-${i}`} className={mine ? "latest" : undefined}>
            <span className="board-place">{i + 1}</span>
            <span className="prize-who">
              {row ? (mine ? t("prizeYou") : (row.name ?? shortAddress(row.player))) : "–"}
              {row ? (
                <span className={`verdict verdict-${row.verdict ?? "wait"}`} role="img" aria-label={mark} title={mark}>
                  {row.verdict === "true" ? "✓" : row.verdict === "false" ? "!" : "…"}
                </span>
              ) : null}
            </span>
            <span className="prize-share">{won === undefined ? "" : `+${suiText(won)}`}</span>
            <strong className="board-score">{row ? formatScore(row.points) : ""}</strong>
          </li>
        );
      })}
    </ol>
  );
}

/** One round: the prize, the rules, who is winning, and the button to join or play. */
export function RoundView(props: {
  r: RoundDetail;
  past: RoundSummary[] | undefined;
  /** The fee is a small test amount, not the real one. */
  testFee: boolean;
  me: string | null;
  now: number;
  busy: boolean;
  onJoin: () => void;
  onPlay: () => void;
  onOpen: (id: string) => void;
  onShare: () => void;
  connect: React.ReactNode;
}) {
  const { r, me, now } = props;
  const phase = phaseOf(r, now);
  const entry = entryOf(r, now);
  const used = r.mine?.runsUsed ?? 0;
  const fee = `${suiText(r.feeMist)} testnet SUI`;
  const others = (props.past ?? []).filter((p) => p.id !== r.id);
  const block = BLOCK_TEXT[entry];
  return (
    <>
      <div className="board-body prize-body">
        <dl className="stats prize-stats">
          <Stat icon="medal" value={suiText(phase === "refunded" ? 0n : prizeMist(r))} label={t("roundPrize")} />
          <Stat icon="peak" value={MODIFIERS[r.modifier]?.name ?? "–"} label={t("roundTrail")} />
          <Stat
            icon="clock"
            value={phase === "open" ? leftText(r.endMs - now) : phase === "checking" && now < r.checkUntilMs ? leftText(r.checkUntilMs - now) : "–"}
            label={phase === "open" ? t("prizeEndsIn") : phase === "checking" ? t("prizePaysIn") : whenText(r, now)}
          />
        </dl>
        {phase === "open" && !r.mine ? (
          <ul className="round-rules">
            <li>
              {t("roundRuleFee")} {fee}
              {props.testFee ? ` (${t("roundTestFee")})` : ` (${t("roundTwoDollars")})`}. {t("roundRuleRuns")} {r.runs} {t("roundRuleBest")}
            </li>
            <li>{t("roundRuleWinners")}</li>
            <li>{t("roundRuleCut")}</li>
            <li>{t("roundRuleRefund")}</li>
          </ul>
        ) : null}
        {phase === "checking" ? <p className="prize-quiet">{t("prizeCheckingBody")}</p> : null}
        {phase === "refunded" ? (
          <p className="prize-block">{t(r.mine && !r.mine.refunded ? "roundRefundComing" : "roundRefundDone")}</p>
        ) : null}
        <p className="round-count">
          <strong>{playersText(r.players)}</strong> {phase === "open" ? `· ${winnersText(r.players)}` : null}
        </p>
        <RoundBoard r={r} me={me} now={now} />
        {phase === "paid" && r.treasuryMist ? (
          <p className="prize-quiet">
            {t("roundPlatform")}: {suiText(r.treasuryMist)} testnet SUI
          </p>
        ) : null}
        {others.length > 0 ? (
          <>
            <h3 className="round-past-title">{t("roundPast")}</h3>
            <ul className="prize-list">
              {others.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => props.onOpen(p.id)}>
                    <span className="prize-list-main">
                      <strong>{dateText(p)}</strong>
                      <span className="prize-list-meta">
                        {playersText(p.players)} · {whenText(p, now)}
                      </span>
                    </span>
                    {phaseOf(p, now) === "refunded" ? null : (
                      <span className="prize-amount">
                        <Icon name="medal" />
                        <strong>{suiText(prizeMist(p))}</strong>
                        <small>testnet SUI</small>
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      {phase === "open" && !me ? props.connect : null}
      {phase === "open" && me && block ? <p className="prize-block">{t(block)}</p> : null}
      {phase === "open" && me && !block ? (
        <>
          <button type="button" className="primary-btn" onClick={entry === "join" ? props.onJoin : props.onPlay} disabled={props.busy}>
            {props.busy
              ? t("prizeApprove")
              : entry === "join"
                ? `${t("roundJoin")} ${fee}`
                : `${t("roundPlayRun")} ${used + 1} ${t("roundRunOf")} ${r.runs}`}
          </button>
          <p className="prize-quiet">{t(entry === "join" ? "roundJoinNote" : "roundPlayNote")}</p>
        </>
      ) : null}
      <button type="button" className="link-btn" onClick={props.onShare}>
        {t("prizeShare")}
      </button>
    </>
  );
}
