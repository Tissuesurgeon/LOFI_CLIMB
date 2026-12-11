import { t } from "../i18n/index.js";

export function StartScreen(props: { onPlay: () => void; onSettings: () => void }) {
  return (
    <section className="panel start-panel">
      <h1>{t("title")}</h1>
      <p>{t("startBody")}</p>
      <button type="button" className="primary-btn" onClick={props.onPlay}>
        {t("play")}
      </button>
      <button type="button" className="link-btn" onClick={props.onSettings}>
        {t("settings")}
      </button>
    </section>
  );
}
