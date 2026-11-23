import wallet from "../i18n/wallet.en.json";
import { slushBrowseUrl } from "../chain/link.js";

export function ConnectWallet(props: { onConnect: () => void; onOther: () => void; onSlushApp: (url: string) => void; appUrl: string; code: string | null }) {
  return (
    <section>
      <h1>{wallet.connectTitle}</h1>
      <p>{wallet.connectBody}</p>
      <button type="button" onClick={props.onConnect}>
        {wallet.connectSlush}
      </button>
      <button type="button" onClick={props.onOther}>
        {wallet.otherWallets}
      </button>
      {props.code ? (
        <button type="button" onClick={() => props.onSlushApp(slushBrowseUrl(props.appUrl, props.code ?? ""))}>
          {wallet.playInSlush}
        </button>
      ) : null}
    </section>
  );
}
