import { t } from "../i18n/index.js";

export function OpenInSlush(props: { url: string; onOpen: (url: string) => void }) {
  return (
    <section>
      <h1>{t("openInSlush")}</h1>
      <p>{t("connectBody")}</p>
      <button type="button" onClick={() => props.onOpen(props.url)}>
        {t("openInSlush")}
      </button>
    </section>
  );
}
