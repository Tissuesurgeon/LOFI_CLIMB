import { formatAltitude, formatScore } from "../game/practice.js";
import { t } from "../i18n/index.js";
import { Stat } from "./ui.js";

export function StartScreen(props: {
  onPlay: () => void;
  onDaily: () => void;
  onSettings: () => void;
  dailyNumber: number;
  /** Today's best daily score on this device, or null before the first try. */
  dailyBest: number | null;
  /** Best score on this device, 0 before the first run. */
  best: number;
  /** Opened from a shared daily link: the daily climb is the main button. */
  dailyFirst?: boolean;
  /** A friend's run from a race link, already replayed. Racing it becomes the main button. */
  rival?: { points: number; distanceM: number } | null;
  onRace?: () => void;
  /** A race link was opened but did not decode or replay. */
  raceBroken?: boolean;
  /** Left out when this build has no server. */
  onPrizes?: () => void;
  onRanked?: () => void;
  onBoard: () => void;
}) {
  const rival = props.rival ?? null;
  if (rival && props.onRace) {
    return (
      <section className="panel start-panel">
        <h1>{t("title")}</h1>
        <p>{t("raceBody")}</p>
        <dl className="stats stats-2">
          <Stat icon="star" value={formatScore(rival.points)} label={t("points")} />
          <Stat icon="peak" value={formatAltitude(rival.distanceM)} label={t("distance")} />
        </dl>
        <p className="start-rival-check">{t("raceChecked")}</p>
        <button type="button" className="primary-btn" onClick={props.onRace}>
          {t("raceFriend")}
        </button>
        <button type="button" className="secondary-btn" onClick={props.onPlay}>
          {t("practiceRun")}
        </button>
        <button type="button" className="secondary-btn" onClick={props.onBoard}>
          {t("boardOpen")}
        </button>
        <button type="button" className="link-btn" onClick={props.onSettings}>
          {t("settings")}
        </button>
      </section>
    );
  }
  const dailyLabel = `${t("daily")} #${props.dailyNumber}`;
  const dailyButton = (
    <button
      type="button"
      className={props.dailyFirst ? "primary-btn" : "secondary-btn gold-btn"}
      onClick={props.onDaily}
    >
      {dailyLabel}
    </button>
  );
  const playButton = (
    <button type="button" className={props.dailyFirst ? "secondary-btn" : "primary-btn"} onClick={props.onPlay}>
      {props.dailyFirst ? t("practiceRun") : t("play")}
    </button>
  );
  return (
    <section className="panel start-panel">
      <h1>{t("title")}</h1>
      <p>{props.dailyFirst ? t("dailyBody") : t("startBody")}</p>
      {props.raceBroken ? <p className="start-rival-broken">{t("raceBroken")}</p> : null}
      {props.best > 0 || props.dailyBest !== null ? (
        <dl className="stats stats-2">
          <Stat icon="medal" value={props.best > 0 ? formatScore(props.best) : "–"} label={t("yourBest")} />
          <Stat icon="star" value={props.dailyBest === null ? "–" : formatScore(props.dailyBest)} label={t("todaysBest")} />
        </dl>
      ) : null}
      {props.dailyFirst ? dailyButton : playButton}
      <div className="run-over-row">
        {props.dailyFirst ? playButton : dailyButton}
        {props.onRanked ? (
          <button type="button" className="secondary-btn" onClick={props.onRanked}>
            {t("rankedOpen")}
          </button>
        ) : null}
        {props.onPrizes ? (
          <button type="button" className="secondary-btn" onClick={props.onPrizes}>
            {t("prizeTitle")}
          </button>
        ) : null}
        <button type="button" className="secondary-btn" onClick={props.onBoard}>
          {t("boardOpen")}
        </button>
      </div>
      <button type="button" className="link-btn" onClick={props.onSettings}>
        {t("settings")}
      </button>
    </section>
  );
}
