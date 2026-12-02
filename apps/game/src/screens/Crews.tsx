import { t } from "../i18n/index.js";

export function Crews(props: { name: string; joinUrl: string; onCreate: () => void; onLeave: () => void }) {
  return (
    <section>
      <h1>{props.name || "Crew"}</h1>
      <p>{props.joinUrl}</p>
      <button type="button" onClick={props.onCreate}>
        {t("createCrew")}
      </button>
      <button type="button" onClick={props.onLeave}>
        {t("leaveCrew")}
      </button>
    </section>
  );
}
