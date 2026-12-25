import { getWalletUniqueIdentifier, useDAppKit, useWallets, type UiWallet } from "@mysten/dapp-kit-react";
import { useState } from "react";
import { connectProblem } from "../chain/connect.js";
import { slushBrowseUrl } from "../chain/signin.js";
import { t } from "../i18n/index.js";

/** The list of wallets to connect with, and what to do when there is none. */
export function WalletChoices(props: { onConnected?: () => void }) {
  const dAppKit = useDAppKit();
  const wallets = useWallets();
  const [notice, setNotice] = useState<string | null>(null);

  function pick(wallet: UiWallet) {
    setNotice(null);
    // Start the connect in this click so the wallet window can open.
    const pending = dAppKit.connectWallet({ wallet });
    void pending.then(
      () => props.onConnected?.(),
      (error: unknown) => {
        const problem = connectProblem(error);
        if (problem.kind === "blocked") setNotice(t("walletBlocked"));
        else if (problem.kind === "no-account") setNotice(t("walletNoAccount"));
        else setNotice(problem.message);
      },
    );
  }

  return (
    <>
      {wallets.map((wallet) => (
        <button key={getWalletUniqueIdentifier(wallet)} type="button" className="connect-choice" onClick={() => pick(wallet)}>
          {wallet.name}
        </button>
      ))}
      {wallets.length === 0 ? <p>{t("walletNone")}</p> : null}
      <a
        className="connect-slush-link"
        href={slushBrowseUrl(window.location.origin, window.location.search.slice(1))}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("openInSlush")}
      </a>
      {notice ? (
        <p className="connect-error" role="alert">
          {notice}
        </p>
      ) : null}
    </>
  );
}
