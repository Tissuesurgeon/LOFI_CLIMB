import { DAppKitProvider } from "@mysten/dapp-kit-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { dAppKit } from "./chain/dappkit.js";
import { t } from "./i18n/index.js";
import { assets } from "./assets/manifest.js";
import { ClimbScene } from "./game/ClimbScene.js";
import { createBrowserDevice } from "./device/browser.js";
import { ConnectWallet } from "./screens/ConnectWallet.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

const device = createBrowserDevice({
  navigator,
  localStorage,
  matchMedia: (query) => window.matchMedia(query),
  open: (url, target, features) => window.open(url, target, features),
});
void device;
void ClimbScene;
void assets;
if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");

createRoot(root).render(
  <StrictMode>
    <DAppKitProvider dAppKit={dAppKit}>
      <h1>{t("title")}</h1>
      <ConnectWallet
        appUrl={window.location.origin}
        query=""
        showSlush={false}
        onConnect={() => undefined}
        onOther={() => undefined}
        onSlushApp={(url) => device.openExternal(url)}
      />
    </DAppKitProvider>
  </StrictMode>,
);
