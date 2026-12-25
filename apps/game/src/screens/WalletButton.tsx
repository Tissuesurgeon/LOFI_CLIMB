import { useDAppKit, useWalletConnection } from "@mysten/dapp-kit-react";
import { useState } from "react";
import { shortAddress } from "../chain/connect.js";
import { t } from "../i18n/index.js";
import { WalletChoices } from "./WalletChoices.js";

export function WalletButton() {
  const dAppKit = useDAppKit();
  const connection = useWalletConnection();
  const [open, setOpen] = useState(false);
  const label = connection.isConnected ? shortAddress(connection.account.address) : t("connectSlush");

  return (
    <div className="connect-slot">
      <button type="button" className="connect-pill" onClick={() => setOpen((value) => !value)}>
        {label}
      </button>
      {open ? (
        <div className="connect-menu" role="dialog" aria-label={t("connectTitle")}>
          <p>{connection.isConnected ? connection.wallet.name : t("connectBody")}</p>
          {connection.isConnected ? (
            <button type="button" className="connect-choice" onClick={() => void dAppKit.disconnectWallet()}>
              {t("disconnect")}
            </button>
          ) : (
            <WalletChoices onConnected={() => setOpen(false)} />
          )}
        </div>
      ) : null}
    </div>
  );
}
