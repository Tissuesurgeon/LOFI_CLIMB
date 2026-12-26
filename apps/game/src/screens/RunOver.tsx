import { calendarWeek, formatAltitude, formatScore, RUNS_PER_WEEK, type PracticeSnapshot } from "../game/practice.js";
import { raceText, runRibbon } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { ChallengeMeter, Digits, Icon, Ribbon, Stat, useCountUp } from "./ui.js";

export function RunOver(props: {
  snap: PracticeSnapshot;
  best: number;
  newBest: boolean;
  rank: number | null;
  onBoard: () => void;
  /** Reduced motion: show the score at once instead of counting up. */
  still?: boolean;
  onAgain: () => void;
  onShare: () => void;
  /** Present when a ghost of the best run is saved. */
  onRace?: () => void;
  touch?: boolean;
  /** Set after a daily climb: today's number, best and tries on this device. */
  daily?: { number: number; best: number; tries: number; improved: boolean } | null;
  /** Challenge mode. Left out when this build has no server. */
  onChallenge?: () => void;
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
  const shown = useCountUp(props.snap.points, props.still ?? false);
  // `best` already counts this run, so on a new best there is nothing to be short of.
  const ribbon = runRibbon({
    points: props.snap.points,
    distanceM: props.snap.distanceM,
    best: props.best,
    newBest: props.newBest,
    daily: daily ? { best: daily.best, improved: daily.improved } : null,
    objective: {
      stat: props.snap.objectiveStat,
      progress: props.snap.objectiveProgress,
      target: props.snap.objectiveTarget,
    },
    rivalPoints: race?.rivalPoints,
  });
  // A new best takes the ribbon; the race, or the best a race win pushed aside, still gets a line.
  const raceLine = race ? raceText(props.snap.points, race.rivalPoints) : null;
  const extra = raceLine === null ? null : raceLine !== ribbon?.text ? raceLine : props.newBest ? t("newBest") : null;
  const place =
    props.rank === null ? null : props.rank > RUNS_PER_WEEK ? t("outsideTop") : `#${props.rank} ${t("thisWeekPlace")}`;
  return (
    <section
      className="panel run-over"
      role="dialog"
      aria-label={`${t("runOver")}: ${formatScore(props.snap.points)} ${t("points")}`}
    >
      <div className="run-over-main">
        <h2>{t("runOver")}</h2>
        <p className="run-over-score" aria-hidden="true">
          <Digits text={formatScore(shown)} />
        </p>
        <p className="run-over-points-label">{t("points")}</p>
        {ribbon ? (
          <Ribbon tone={ribbon.tone} kind={ribbon.close} className={ribbon.close ? "run-over-close" : undefined}>
            {ribbon.text}
          </Ribbon>
        ) : null}
        {extra ? <p className="run-over-daily">{extra}</p> : null}
        {daily ? (
          <p className="run-over-daily">
            {t("daily")} #{daily.number} · best {formatScore(daily.best)} ·{" "}
            {daily.tries === 1 ? "1 try" : `${daily.tries} tries`}
          </p>
        ) : null}
        <button type="button" className="run-over-rank" onClick={props.onBoard}>
          <Icon name="medal" />
          <span>{place ?? `${t("week")} ${calendarWeek(props.snap.week)}`}</span>
          <span className="run-over-rank-go">{t("seeBoard")}</span>
        </button>
      </div>
      <div className="run-over-side">
        <dl className="stats">
          <Stat icon="peak" value={formatAltitude(props.snap.distanceM)} label={t("distance")} />
          <Stat icon="ball" value={formatScore(obstacles)} label={t("obstacles")} />
          <Stat icon="near" value={formatScore(c.nearMisses)} label={t("nearMisses")} />
          <Stat icon="flake" value={formatScore(c.snowflakes)} label={t("snowflakes")} />
        </dl>
        <div className="run-over-challenge">
          <p className="run-over-challenge-name">{props.snap.modifierName}</p>
          <ChallengeMeter snap={props.snap} />
        </div>
        <button type="button" className="primary-btn" onClick={props.onAgain}>
          {props.touch ? t("tapToRunAgain") : `${t("runAgain")} (Space)`}
        </button>
        <div className="run-over-row">
          {daily && props.onShareDaily ? (
            <button type="button" className="secondary-btn gold-btn" onClick={props.onShareDaily}>
              {t("shareDaily")}
            </button>
          ) : null}
          {props.onChallenge ? (
            <button type="button" className="secondary-btn gold-btn" onClick={props.onChallenge}>
              {t("prizeTitle")}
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
      </div>
    </section>
  );
}
