import { DAppKitProvider } from "@mysten/dapp-kit-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { dAppKit } from "./chain/dappkit.js";
import { t } from "./i18n/index.js";
import { assets } from "./assets/manifest.js";
import { ClimbScene } from "./game/ClimbScene.js";
import { pickPlatform } from "./platform/index.js";
import { ConnectWallet } from "./screens/ConnectWallet.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

const platform = pickPlatform();
void platform.init();
void ClimbScene;
void assets;

createRoot(root).render(
  <StrictMode>
    <DAppKitProvider dAppKit={dAppKit}>
      <h1>{t("title")}</h1>
      <ConnectWallet
        appUrl={window.location.origin}
        code={null}
        onConnect={() => undefined}
        onOther={() => undefined}
        onSlushApp={(url) => platform.openLink(url)}
      />
    </DAppKitProvider>
  </StrictMode>,
);
