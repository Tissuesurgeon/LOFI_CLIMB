import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import en from "./i18n/en.json";

const root = document.getElementById("root");
if (!root) {
  throw new Error("missing #root");
}

createRoot(root).render(
  <StrictMode>
    <h1>{en.title}</h1>
  </StrictMode>,
);
