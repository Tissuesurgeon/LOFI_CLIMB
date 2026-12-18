import { formatAltitude, formatPoints } from "../game/practice.js";
import { t } from "../i18n/index.js";

export function StartScreen(props: {
  onPlay: () => void;
  onDaily: () => void;
  onSettings: () => void;
  dailyNumber: number;
  /** Today's best daily score on this device, or null before the first try. */
  dailyBest: number | null;
  /** Opened from a shared daily link: the daily climb is the main button. */
  dailyFirst?: boolean;
  /** A friend's run from a race link, already replayed. Racing it becomes the main button. */
  rival?: { points: number; distanceM: number } | null;
  onRace?: () => void;
  /** A race link was opened but did not decode or replay. */
  raceBroken?: boolean;
}) {
  const rival = props.rival ?? null;
  if (rival && props.onRace) {
    return (
      <section className="panel start-panel">
        <h1>{t("title")}</h1>
        <p>{t("raceBody")}</p>
        <p className="start-rival">
          {formatPoints(rival.points)} pts · {formatAltitude(rival.distanceM)}
          <span className="start-rival-check"> · {t("raceChecked")}</span>
        </p>
        <button type="button" className="primary-btn" onClick={props.onRace}>
          {t("raceFriend")}
        </button>
        <button type="button" className="secondary-btn" onClick={props.onPlay}>
          {t("practiceRun")}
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
      className={props.dailyFirst ? "primary-btn" : "secondary-btn daily-btn"}
      onClick={props.onDaily}
    >
      {dailyLabel}
      {props.dailyBest !== null ? <span className="daily-btn-best"> · best {formatPoints(props.dailyBest)}</span> : null}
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
      {props.dailyFirst ? dailyButton : playButton}
      {props.dailyFirst ? playButton : dailyButton}
      <button type="button" className="link-btn" onClick={props.onSettings}>
        {t("settings")}
      </button>
    </section>
  );
}
