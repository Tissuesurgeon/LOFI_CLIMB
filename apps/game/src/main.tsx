import { DAppKitProvider } from "@mysten/dapp-kit-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { dAppKit } from "./chain/dappkit.js";
import { createBrowserDevice } from "./device/browser.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

const device = createBrowserDevice({
  navigator,
  localStorage,
  matchMedia: (query) => window.matchMedia(query),
  open: (url, target, features) => window.open(url, target, features),
});

if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");

createRoot(root).render(
  <StrictMode>
    <DAppKitProvider dAppKit={dAppKit}>
      <App device={device} />
    </DAppKitProvider>
  </StrictMode>,
);
