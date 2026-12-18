import { calendarWeek, formatPoints, type PracticeSnapshot } from "../game/practice.js";
import { t } from "../i18n/index.js";

export function RunOver(props: {
  snap: PracticeSnapshot;
  best: number;
  newBest: boolean;
  rank: number | null;
  onAgain: () => void;
  onShare: () => void;
  /** Present when a ghost of the best run is saved. */
  onRace?: () => void;
  touch?: boolean;
  /** Set after a daily climb: today's number, best and tries on this device. */
  daily?: { number: number; best: number; tries: number; improved: boolean } | null;
  /** Offered after a practice run. */
  onDaily?: () => void;
  /** Offered after a daily climb. */
  onPractice?: () => void;
  onShareDaily?: () => void;
  /** Feedback after sharing, such as "Copied". */
  shareNote?: string | null;
  /** Set after racing a friend's ghost. */
  race?: { rivalPoints: number } | null;
}) {
  const race = props.race ?? null;
  const daily = props.daily ?? null;
  const c = props.snap.counters;
  const obstacles = c.spikes + c.boulders + c.owls + c.crevasses;
  const under = props.best > props.snap.points ? props.best - props.snap.points : 0;
  const target = String(props.snap.objectiveTarget);
  const rest = props.snap.objectiveLabel.startsWith(target)
    ? props.snap.objectiveLabel.slice(target.length).trim()
    : props.snap.objectiveLabel;
  return (
    <section className="panel run-over" role="dialog" aria-label="Run over">
      <h2>RUN OVER</h2>
      <p className="run-over-score">{formatPoints(props.snap.points)}</p>
      <p className="run-over-points-label">{t("points")}</p>
      <p className="run-over-break">
        <span>Distance {props.snap.distanceM.toLocaleString()}</span>
        <span>Obstacles {obstacles}</span>
        <span>Near misses {c.nearMisses}</span>
        <span>Snowflakes {c.snowflakes}</span>
      </p>
      {daily ? (
        <p className="run-over-daily">
          {t("daily")} #{daily.number} · best {formatPoints(daily.best)} ·{" "}
          {daily.tries === 1 ? "1 try" : `${daily.tries} tries`}
        </p>
      ) : null}
      {race ? (
        <p className={props.snap.points > race.rivalPoints ? "run-over-banner run-over-win" : "run-over-race"}>
          {props.snap.points > race.rivalPoints
            ? `${t("beatFriend")} ${(props.snap.points - race.rivalPoints).toLocaleString()} pts!`
            : props.snap.points === race.rivalPoints
              ? t("tiedFriend")
              : `${(race.rivalPoints - props.snap.points).toLocaleString()} pts ${t("shortOfFriend")}`}
        </p>
      ) : null}
      {props.newBest ? <p className="run-over-banner">{t("newBest")}</p> : null}
      {!props.newBest && daily?.improved ? <p className="run-over-banner">{t("dailyBest")}</p> : null}
      {!props.newBest && !daily?.improved && under > 0 && under <= Math.max(50, Math.ceil(props.best * 0.05)) ? (
        <p className="run-over-banner">
          {t("nearMiss")} {under} pts from your week best
        </p>
      ) : null}
      <p className="run-over-rank">
        Week {calendarWeek(props.snap.week)}
        {props.rank ? ` rank #${props.rank}` : ""}
        <br />
        {props.snap.modifierName}: {props.snap.objectiveProgress}/{props.snap.objectiveTarget} {rest}
      </p>
      <button type="button" className="primary-btn" onClick={props.onAgain}>
        {props.touch ? t("tapToRunAgain") : `${t("runAgain")} (Space)`}
      </button>
      <div className="run-over-row">
        {daily && props.onShareDaily ? (
          <button type="button" className="secondary-btn share-daily-btn" onClick={props.onShareDaily}>
            {t("shareDaily")}
          </button>
        ) : null}
        {props.onDaily ? (
          <button type="button" className="secondary-btn" onClick={props.onDaily}>
            {t("daily")}
          </button>
        ) : null}
        {props.onPractice ? (
          <button type="button" className="secondary-btn" onClick={props.onPractice}>
            {t("practiceRun")}
          </button>
        ) : null}
        {props.onRace ? (
          <button type="button" className="secondary-btn" onClick={props.onRace}>
            {t("raceBest")}
          </button>
        ) : null}
        {daily ? null : (
          <button type="button" className="secondary-btn" onClick={props.onShare}>
            {race ? t("sendBack") : t("shareGhost")}
          </button>
        )}
      </div>
      {props.shareNote ? (
        <p className="run-over-note" role="status">
          {props.shareNote}
        </p>
      ) : null}
      {props.touch ? null : <p className="run-over-hint">{t("restartHint")}</p>}
    </section>
  );
}
