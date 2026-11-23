import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { t } from "./i18n/index.js";
import { pickPlatform } from "./platform/index.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

const platform = pickPlatform();
void platform.init();

createRoot(root).render(
  <StrictMode>
    <h1>{t("title")}</h1>
  </StrictMode>,
);
