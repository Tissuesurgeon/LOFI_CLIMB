import { formatTestnetSui } from "@lofi/sdk";
import { minimumBalanceMist } from "../chain/state.js";
import { t } from "../i18n/index.js";

export function GetTestnetSui(props: { address: string; balanceMist: bigint; onOpenFaucet: () => void; onCopy: () => void }) {
  return (
    <section>
      <p>{t("lowBalance")}</p>
      <p>{props.address}</p>
      <button type="button" onClick={props.onCopy}>
        Copy
      </button>
      <button type="button" onClick={props.onOpenFaucet}>
        Open faucet
      </button>
      <p>{t("faucetBody")}</p>
      <p>{`A full run costs about ${formatTestnetSui(minimumBalanceMist() / 20n)} testnet SUI.`}</p>
      <p>{`Balance: ${formatTestnetSui(props.balanceMist)} testnet SUI. It has no value.`}</p>
    </section>
  );
}
