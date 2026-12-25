import { t } from "../i18n/index.js";

export function PauseCard(props: { onResume: () => void; onSettings: () => void; touch: boolean; note?: string | null }) {
  return (
    <section className="panel pause-panel" role="dialog" aria-label={t("paused")}>
      <h2>{t("paused")}</h2>
      {props.note ? <p className="prize-quiet">{props.note}</p> : null}
      <button type="button" className="primary-btn" onClick={props.onResume} autoFocus>
        {props.touch ? t("resume") : `${t("resume")} (Space)`}
      </button>
      <button type="button" className="secondary-btn" onClick={props.onSettings}>
        {t("settings")}
      </button>
    </section>
  );
}

/** The 3-2-1 shown before play continues. */
export function Countdown(props: { value: number }) {
  return (
    <p className="countdown" key={props.value} aria-live="assertive">
      {props.value}
    </p>
  );
}
