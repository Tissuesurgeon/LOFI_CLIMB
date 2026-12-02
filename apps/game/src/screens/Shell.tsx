import type { ReactNode } from "react";
import { t } from "../i18n/index.js";

export function Shell(props: { children: ReactNode; wide?: ReactNode }) {
  return (
    <div className="stage">
      <main>{props.children}</main>
      <aside className="side">{props.wide}</aside>
      <p className="keys">
        {t("tutorial")} Space climbs. Enter cashes out.
      </p>
    </div>
  );
}
