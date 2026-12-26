import { formatTestnetSui, payout, winners, type RoundKind } from "@lofi/sdk";
import { MODIFIERS } from "@lofi/sim";
import { leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { phaseOf, type RoundState } from "../prize/prizeRun.js";
import { Icon, Stat } from "./ui.js";

export interface RoundSummary {
  id: string;
  kind: RoundKind;
  index: number;
  feeMist: string;
  modifier: number;
  runs: number;
  joinUntilMs: number;
  endMs: number;
  checkUntilMs: number;
  players: number;
  state: RoundState;
  mine: { runsUsed: number; barred: boolean; refunded: boolean; points: number } | null;
}

export const roundTitle = (kind: RoundKind) => t(kind === "daily" ? "roundDaily" : "roundWeekly");

export const suiText = (mist: string | bigint) => formatTestnetSui(BigInt(mist));

/** What the winners share right now: every fee, less the platform's part. */
export function prizeMist(r: Pick<RoundSummary, "feeMist" | "players">): bigint {
  const pot = payout(BigInt(r.feeMist), r.players);
  return pot ? pot.places.reduce((a, b) => a + b, 0n) : BigInt(r.feeMist) * BigInt(r.players);
}

/** "Ends in 2 h 5 min", "Pays out in 40 min", "Paid out". */
export function whenText(r: RoundSummary, now: number): string {
  const phase = phaseOf(r, now);
  if (phase === "open") return `${t("prizeEndsIn")} ${leftText(r.endMs - now)}`;
  if (phase === "checking") {
    return now < r.checkUntilMs ? `${t("prizePaysIn")} ${leftText(r.checkUntilMs - now)}` : t("prizePaysSoon");
  }
  return t(phase === "paid" ? "prizePaid" : "roundRefunded");
}

/** The day a daily round ran, or the Monday its week began. */
export function dateText(r: Pick<RoundSummary, "kind" | "endMs">): string {
  const start = new Date(r.endMs - (r.kind === "daily" ? 1 : 7) * 86_400_000);
  const day = start.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return r.kind === "daily" ? day : `${t("week")} ${t("roundOf")} ${day}`;
}

export function playersText(count: number): string {
  return `${count} ${t(count === 1 ? "roundPlayer" : "roundPlayers")}`;
}

export function winnersText(players: number): string {
  if (players === 0) return t("roundFirst");
  if (players === 1) return t("roundNeedsTwo");
  const count = winners(players);
  return `${t("roundTop")} ${count} ${t(count === 1 ? "roundWins" : "roundWin")}`;
}

function Card(props: { kind: RoundKind; round: RoundSummary | null; now: number; onOpen: (id: string) => void }) {
  const { round, now } = props;
  const open = round !== null && phaseOf(round, now) === "open";
  return (
    <li className="round-card">
      <div className="round-card-head">
        <strong>{roundTitle(props.kind)}</strong>
        {round ? <span className="chip chip-blue">{MODIFIERS[round.modifier]?.name}</span> : null}
      </div>
      {round ? (
        <>
          <dl className="stats prize-stats">
            <Stat icon="medal" value={suiText(prizeMist(round))} label={t("roundPrize")} />
            <Stat icon="star" value={suiText(round.feeMist)} label={t("roundEntry")} />
            <Stat icon="clock" value={open ? leftText(round.endMs - now) : "–"} label={open ? t("prizeEndsIn") : whenText(round, now)} />
          </dl>
          <p className="prize-quiet">
            {playersText(round.players)}. {winnersText(round.players)}.
            {round.mine ? ` ${t("roundYouAreIn")}: ${Math.max(0, round.runs - round.mine.runsUsed)}/${round.runs} ${t("roundRunsLeft")}.` : ""}
          </p>
          <button type="button" className={open ? "primary-btn" : "secondary-btn"} onClick={() => props.onOpen(round.id)}>
            {open ? `${t(round.mine ? "roundContinue" : "roundOpen")}` : t("roundResults")}
          </button>
        </>
      ) : (
        <p className="prize-quiet">
          <Icon name="clock" /> {t("roundSoon")}
        </p>
      )}
    </li>
  );
}

/** Challenge mode's front page: today's round and this week's. */
export function Rounds(props: {
  rounds: { daily: RoundSummary | null; weekly: RoundSummary | null } | undefined;
  now: number;
  onOpen: (id: string) => void;
}) {
  if (!props.rounds) return <p className="prize-quiet prize-waiting">{t("prizeLoading")}</p>;
  return (
    <ul className="board-body round-cards">
      <Card kind="daily" round={props.rounds.daily} now={props.now} onOpen={props.onOpen} />
      <Card kind="weekly" round={props.rounds.weekly} now={props.now} onOpen={props.onOpen} />
    </ul>
  );
}
