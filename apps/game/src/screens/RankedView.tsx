import { RANKED_LIMITS } from "@lofi/sdk";
import { MODIFIERS, msUntilNextWeek, OBJECTIVES } from "@lofi/sim";
import { shortAddress } from "../chain/connect.js";
import { formatScore, objectiveText } from "../game/practice.js";
import { leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { Icon } from "./ui.js";

export interface RankedBoardData {
  /** What the contract drew for the week, or null before its first run. */
  rules: { modifier: number; objective: number } | null;
  rows: { player: string; name: string | null; score: number; objectiveMet: boolean; checked: boolean }[];
  mine: { score: number } | null;
}

/** With less than this left in the week, a run may be saved too late to rank. */
export const LATE_MS = 15 * 60_000;

/** The week's rules and places. `board` is undefined while it loads. */
export function RankedList(props: { board: RankedBoardData | undefined; me: string | null }) {
  const { board, me } = props;
  if (!board) return <p className="prize-quiet prize-waiting">{t("prizeLoading")}</p>;
  const objective = board.rules ? OBJECTIVES[board.rules.objective] : undefined;
  return (
    <>
      <p className="ranked-rules">
        {board.rules && objective ? (
          <>
            <span className="chip chip-blue">{MODIFIERS[board.rules.modifier]?.name}</span>
            <span>
              {objectiveText(objective.stat, objective.target)}: +{RANKED_LIMITS.objectiveBonus}
            </span>
          </>
        ) : (
          t("rankedNoRules")
        )}
      </p>
      {board.rows.length === 0 ? (
        <div className="board-note">
          <img src="/art/runner/lofi-sit.webp" alt="" />
          <p>{t("rankedEmpty")}</p>
        </div>
      ) : (
        <ol className="board-list prize-board">
          {board.rows.map((row, i) => {
            const mark = t(row.checked ? "prizeChecked" : "prizeWaiting");
            return (
              <li key={row.player} className={row.player === me ? "latest" : undefined}>
                <span className="board-place">{i + 1}</span>
                <span className="prize-who">
                  {row.player === me ? t("prizeYou") : (row.name ?? shortAddress(row.player))}
                  <span className={`verdict verdict-${row.checked ? "true" : "wait"}`} role="img" aria-label={mark} title={mark}>
                    {row.checked ? "✓" : "…"}
                  </span>
                </span>
                <span className="prize-share">{row.objectiveMet ? `+${RANKED_LIMITS.objectiveBonus}` : ""}</span>
                <strong className="board-score">{formatScore(row.score)}</strong>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

/** The ranked screen: this week's rules, the board, and the button that starts a run on chain. */
export function RankedView(props: {
  board: RankedBoardData | undefined;
  me: string | null;
  now: number;
  busy: boolean;
  onPlay: () => void;
  connect: React.ReactNode;
}) {
  const left = msUntilNextWeek(props.now);
  return (
    <>
      <div className="board-body prize-body">
        <RankedList board={props.board} me={props.me} />
      </div>
      {props.me ? (
        <button type="button" className="primary-btn" onClick={props.onPlay} disabled={props.busy}>
          {props.busy ? t("prizeApprove") : t("rankedPlay")}
        </button>
      ) : (
        props.connect
      )}
      <p className={left < LATE_MS ? "prize-block" : "prize-quiet"}>
        <Icon name="clock" /> {t("resetsIn")} {leftText(left)}. {t(left < LATE_MS ? "rankedLate" : "rankedNote")}
      </p>
    </>
  );
}
