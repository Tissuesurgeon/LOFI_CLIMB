import { formatAltitude, formatScore } from "../game/practice.js";
import { leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { rulesOf, saveBy, type PrizeTry } from "../prize/prizeRun.js";
import { Digits, Ribbon, Stat, useCountUp } from "./ui.js";

export interface SavedPlace {
  /** Place on the contract's board, 0 if off it. */
  rank: number;
  /** False when an earlier try is still the player's best. */
  better: boolean;
  /** A ranked run saved after its week ended: kept on chain, but not ranked. */
  uncounted?: boolean;
}

/** After a prize try or a ranked run: the score, and the button that saves it on chain. */
export function PrizeOver(props: {
  attempt: PrizeTry;
  /** Points added for the week's objective on a ranked run. */
  bonus: number;
  me: string | null;
  now: number;
  busy: boolean;
  saved: SavedPlace | null;
  still: boolean;
  onSave: () => void;
  onSee: () => void;
  onDrop: () => void;
  connect: React.ReactNode;
}) {
  const { attempt, now } = props;
  const run = attempt.run!;
  const ranked = attempt.ranked !== undefined;
  const score = run.points + props.bonus;
  const shown = useCountUp(score, props.still);
  const left = saveBy(attempt) - now;
  const capped = !ranked && run.ticks >= rulesOf(attempt).maxTicks;
  const saved = props.saved;
  const ribbon = saved
    ? saved.better && saved.rank > 0
      ? `${t("prizeSaved")}: #${saved.rank}`
      : t("prizeSaved")
    : attempt.toBeat === null || score > attempt.toBeat
      ? t("prizeLeading")
      : `${formatScore(attempt.toBeat - score + 1)} pts ${t("prizeToBeat")}`;
  return (
    <section className="panel run-over prize-over" role="dialog" aria-label={`${t("runOver")}: ${formatScore(score)} ${t("points")}`}>
      <div className="run-over-main">
        <h2>{attempt.title}</h2>
        <p className="run-over-score" aria-hidden="true">
          <Digits text={formatScore(shown)} />
        </p>
        <p className="run-over-points-label">{t("points")}</p>
        <Ribbon tone={saved ? "green" : attempt.toBeat !== null && score <= attempt.toBeat ? "ice" : "gold"}>{ribbon}</Ribbon>
        {props.bonus > 0 ? (
          <p className="run-over-daily">
            {t("challengeDone")} +{props.bonus}
          </p>
        ) : null}
        {saved?.uncounted ? <p className="run-over-daily">{t("rankedUncounted")}</p> : null}
        {saved && !saved.better && !saved.uncounted ? <p className="run-over-daily">{t("prizeNotBest")}</p> : null}
        {capped ? <p className="run-over-daily">{t("prizeTop")}</p> : null}
      </div>
      <div className="run-over-side">
        <dl className="stats">
          <Stat icon="peak" value={formatAltitude(run.distanceM)} label={t("distance")} />
          <Stat icon="ball" value={formatScore(run.obstacles)} label={t("obstacles")} />
          <Stat icon="near" value={formatScore(run.nearMisses)} label={t("nearMisses")} />
          <Stat icon="flake" value={formatScore(run.snowflakes)} label={t("snowflakes")} />
        </dl>
        {saved || left <= 0 ? (
          <>
            {saved ? null : <p className="prize-block">{t(ranked ? "rankedSaveLate" : "prizeSaveLate")}</p>}
            <button type="button" className="primary-btn" onClick={props.onSee}>
              {t(ranked ? "seeBoard" : "prizeSeeBoard")}
            </button>
          </>
        ) : (
          <>
            {props.me === attempt.player ? (
              <button type="button" className="primary-btn" onClick={props.onSave} disabled={props.busy}>
                {props.busy ? t("prizeApprove") : t("prizeSave")}
              </button>
            ) : props.me ? (
              <p className="prize-block">{t("prizeWrongWallet")}</p>
            ) : (
              props.connect
            )}
            <p className="prize-quiet">
              {t("prizeSaveNote")} {leftText(left)}.
            </p>
            <button type="button" className="link-btn" onClick={props.onDrop} disabled={props.busy}>
              {t("prizeDrop")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
