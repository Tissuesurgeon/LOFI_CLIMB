import {
  getWalletUniqueIdentifier,
  useDAppKit,
  useWalletConnection,
  useWallets,
  type UiWallet,
} from "@mysten/dapp-kit-react";
import { useState } from "react";
import { connectProblem, shortAddress } from "../chain/connect.js";
import { slushBrowseUrl } from "../chain/signin.js";
import { t } from "../i18n/index.js";

export function WalletButton() {
  const dAppKit = useDAppKit();
  const wallets = useWallets();
  const connection = useWalletConnection();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const slushHref = slushBrowseUrl(window.location.origin);

  function pick(wallet: UiWallet) {
    setNotice(null);
    // Start the connect in this click so the wallet window can open.
    const pending = dAppKit.connectWallet({ wallet });
    void pending.then(
      () => {
        setNotice(null);
        setOpen(false);
      },
      (error: unknown) => {
        const problem = connectProblem(error);
        if (problem.kind === "blocked") setNotice(t("walletBlocked"));
        else if (problem.kind === "no-account") setNotice(t("walletNoAccount"));
        else setNotice(problem.message);
      },
    );
  }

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
            wallets.map((wallet) => (
              <button
                key={getWalletUniqueIdentifier(wallet)}
                type="button"
                className="connect-choice"
                onClick={() => pick(wallet)}
              >
                {wallet.name}
              </button>
            ))
          )}
          {!connection.isConnected && wallets.length === 0 ? <p>{t("walletNone")}</p> : null}
          <a className="connect-slush-link" href={slushHref} target="_blank" rel="noopener noreferrer">
            {t("openInSlush")}
          </a>
          {notice ? <p className="connect-error">{notice}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
