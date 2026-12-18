import { formatPoints } from "../game/practice.js";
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
}) {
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
      {props.dailyFirst ? dailyButton : playButton}
      {props.dailyFirst ? playButton : dailyButton}
      <button type="button" className="link-btn" onClick={props.onSettings}>
        {t("settings")}
      </button>
    </section>
  );
}
