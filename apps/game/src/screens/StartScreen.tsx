import { formatAltitude, formatScore } from "../game/practice.js";
import { t } from "../i18n/index.js";
import { Icon, Stat } from "./ui.js";

export function StartScreen(props: {
  onPlay: () => void;
  onDaily: () => void;
  onSettings: () => void;
  dailyNumber: number;
  /** Best score on this device, 0 before the first run. */
  best: number;
  /** Opened from a shared daily link: the daily climb is the main button. */
  dailyFirst?: boolean;
  /** A friend's run from a race link, already replayed. Racing it becomes the main button. */
  rival?: { points: number; distanceM: number } | null;
  onRace?: () => void;
  /** A race link was opened but did not decode or replay. */
  raceBroken?: boolean;
  /** Challenge mode. Left out when this build has no server. */
  onChallenge?: () => void;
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
  return (
    <section className="panel start-panel">
      <h1>{t("title")}</h1>
      <p>{props.dailyFirst ? t("dailyBody") : t("startBody")}</p>
      {props.raceBroken ? <p className="start-rival-broken">{t("raceBroken")}</p> : null}
      {props.best > 0 ? (
        <p className="start-best">
          <Icon name="medal" /> {t("yourBest")}: <strong>{formatScore(props.best)}</strong>
        </p>
      ) : null}
      {props.dailyFirst ? (
        <button type="button" className="primary-btn" onClick={props.onDaily}>
          {dailyLabel}
        </button>
      ) : null}
      <button type="button" className={props.dailyFirst ? "secondary-btn" : "primary-btn"} onClick={props.onPlay}>
        {t("practiceRun")}
        <small>{t("trialNote")}</small>
      </button>
      {props.onChallenge ? (
        <button type="button" className="secondary-btn gold-btn mode-btn" onClick={props.onChallenge}>
          {t("prizeTitle")}
          <small>{t("challengeNote")}</small>
        </button>
      ) : null}
      <button type="button" className="secondary-btn" onClick={props.onBoard}>
        {t("boardOpen")}
      </button>
      <button type="button" className="link-btn" onClick={props.onSettings}>
        {t("settings")}
      </button>
    </section>
  );
}
