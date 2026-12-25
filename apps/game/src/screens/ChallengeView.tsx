import { formatTestnetSui, shares } from "@lofi/sdk";
import { MODIFIERS } from "@lofi/sim";
import { shortAddress } from "../chain/connect.js";
import { formatScore } from "../game/practice.js";
import { leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { phaseOf } from "../prize/prizeRun.js";
import { whenText, type ChallengeSummary } from "./Challenges.js";
import { Icon, Stat } from "./ui.js";

export interface ChallengeDetail extends ChallengeSummary {
  params: number[];
  paid: { player: string; mist: string }[] | null;
  returnedMist: string | null;
  creatorName: string | null;
  rows: { player: string; name: string | null; points: number; savedMs: number; verdict: "true" | "false" | null }[];
  mine: { triesUsed: number; barred: boolean } | null;
}

/** No new try with less than this left: a run and two approvals would not fit. */
export const LAST_START_MS = 3 * 60_000;

export type EntryBlock = "own" | "barred" | "no-tries" | "ends-soon" | null;

export function entryBlock(c: ChallengeDetail, me: string, now: number): EntryBlock {
  if (c.creator === me) return "own";
  if (c.mine?.barred) return "barred";
  if ((c.mine?.triesUsed ?? 0) >= c.tries) return "no-tries";
  if (c.endMs - now < LAST_START_MS) return "ends-soon";
  return null;
}

const BLOCK_TEXT = {
  own: "prizeOwn",
  barred: "prizeBarred",
  "no-tries": "prizeNoTries",
  "ends-soon": "prizeEndsSoon",
} as const;

const VERDICT = { true: "prizeChecked", false: "prizeWrong" } as const;

/** One challenge: the prize, who is winning, and the button to play. */
export function ChallengeView(props: {
  c: ChallengeDetail;
  me: string | null;
  now: number;
  busy: boolean;
  onPlay: () => void;
  onShare: () => void;
  onCancel: () => void;
  connect: React.ReactNode;
}) {
  const { c, me, now } = props;
  const phase = phaseOf(c, now);
  const amounts = shares(BigInt(c.prizeMist), c.split);
  const block = me ? entryBlock(c, me, now) : null;
  const left = c.tries - (c.mine?.triesUsed ?? 0);
  const anyTry = c.rows.length > 0 || (c.mine?.triesUsed ?? 0) > 0;
  const paidTo = (player: string) => c.paid?.find((row) => row.player === player)?.mist;
  const returned = BigInt(c.returnedMist ?? "0");
  return (
    <>
      <div className="board-body prize-body">
        <dl className="stats prize-stats">
          <Stat icon="medal" value={formatTestnetSui(BigInt(c.prizeMist))} label="testnet SUI" />
          <Stat
            icon="clock"
            value={phase === "open" ? leftText(c.endMs - now) : phase === "checking" && now < c.checkUntilMs ? leftText(c.checkUntilMs - now) : "–"}
            label={phase === "open" ? t("prizeEndsIn") : phase === "checking" ? t("prizePaysIn") : whenText(c, now)}
          />
          <Stat icon="peak" value={MODIFIERS[c.modifier]?.name ?? "–"} label={t("prizeFormCondition")} />
        </dl>
        {phase === "checking" ? <p className="prize-quiet">{t("prizeCheckingBody")}</p> : null}
        <ol className="board-list prize-board">
          {Array.from({ length: Math.max(c.split.length, c.rows.length) }, (_, i) => {
            const row = c.rows[i];
            const mine = row !== undefined && row.player === me;
            const won = row ? paidTo(row.player) : undefined;
            const amount = c.paid ? (won === undefined ? null : BigInt(won)) : (amounts[i] ?? null);
            return (
              <li key={row?.player ?? `empty-${i}`} className={mine ? "latest" : undefined}>
                <span className="board-place">{i + 1}</span>
                <span className="prize-who">
                  {row ? (mine ? t("prizeYou") : (row.name ?? shortAddress(row.player))) : "–"}
                  {row ? (
                    <span
                      className={`verdict verdict-${row.verdict ?? "wait"}`}
                      role="img"
                      aria-label={t(row.verdict ? VERDICT[row.verdict] : "prizeWaiting")}
                      title={t(row.verdict ? VERDICT[row.verdict] : "prizeWaiting")}
                    >
                      {row.verdict === "true" ? "✓" : row.verdict === "false" ? "!" : "…"}
                    </span>
                  ) : null}
                </span>
                <span className="prize-share">{amount === null ? "" : formatTestnetSui(amount)}</span>
                <strong className="board-score">{row ? formatScore(row.points) : ""}</strong>
              </li>
            );
          })}
        </ol>
        {c.rows.length === 0 && phase === "open" ? <p className="prize-quiet">{t("prizeNobody")}</p> : null}
        {phase === "paid" && returned > 0n ? (
          <p className="prize-quiet">
            {formatTestnetSui(returned)} testnet SUI {t("prizeReturned")}
          </p>
        ) : null}
        <p className="prize-quiet">
          {t("prizeBy")} {c.creator === me ? t("prizeYou").toLowerCase() : (c.creatorName ?? shortAddress(c.creator))}
        </p>
      </div>
      {phase === "open" && !me ? props.connect : null}
      {phase === "open" && me && block ? <p className="prize-block">{t(BLOCK_TEXT[block])}</p> : null}
      {phase === "open" && me && !block ? (
        <>
          <button type="button" className="primary-btn" onClick={props.onPlay} disabled={props.busy}>
            {props.busy ? t("prizeApprove") : t("prizePlay")}
          </button>
          <p className="prize-quiet">
            <Icon name="ball" /> {left} {t(left === 1 ? "prizeTryLeft" : "prizeTriesLeft")}. {t("prizePlayNote")}
          </p>
        </>
      ) : null}
      <div className="run-over-row">
        {phase === "open" && c.creator === me && !anyTry ? (
          <button type="button" className="secondary-btn" onClick={props.onCancel} disabled={props.busy}>
            {t("prizeCancel")}
          </button>
        ) : null}
        <button type="button" className="secondary-btn" onClick={props.onShare}>
          {t("prizeShare")}
        </button>
      </div>
    </>
  );
}
