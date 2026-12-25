import { t } from "../i18n/index.js";

/** Shown when a run was asked for before the art had loaded. */
export function LoadingCard({ loaded }: { loaded: number }) {
  const percent = Math.round(loaded * 100);
  return (
    <section className="panel start-panel">
      <h1>{t("loadingArt")}</h1>
      <p>{t("loadingBody")}</p>
      <div
        className="meter-track load-track"
        role="progressbar"
        aria-label={t("loadingArt")}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
    </section>
  );
}
