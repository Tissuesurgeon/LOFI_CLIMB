import { slushBrowseUrl } from "../chain/signin.js";
import { t } from "../i18n/index.js";

export function ConnectWallet(props: { onConnect: () => void; onOther: () => void; onSlushApp: (url: string) => void; appUrl: string; query: string; showSlush: boolean }) {
  return (
    <section>
      <h1>{t("connectTitle")}</h1>
      <p>{t("connectBody")}</p>
      <button type="button" onClick={props.onConnect}>
        {t("connectSlush")}
      </button>
      <button type="button" onClick={props.onOther}>
        {t("otherWallets")}
      </button>
      {props.showSlush ? (
        <button type="button" onClick={() => props.onSlushApp(slushBrowseUrl(props.appUrl, props.query))}>
          {t("openInSlush")}
        </button>
      ) : null}
    </section>
  );
}
