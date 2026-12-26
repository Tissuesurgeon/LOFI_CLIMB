import type { ReactNode } from "react";
import { t } from "../i18n/index.js";

export function GameShell(props: {
  children: ReactNode;
  overlay?: ReactNode;
  controls?: ReactNode;
  connect: ReactNode;
  offline?: boolean;
  highContrast?: boolean;
}) {
  return (
    <div className={props.highContrast ? "app high-contrast" : "app"}>
      {props.offline ? <p className="offline-banner">{t("offline")}</p> : null}
      <div className="stage-wrap">
        <div className="game-stage">
          {props.children}
          {props.connect}
          {props.overlay}
          {props.controls ? (
            <div className="touch-controls" onContextMenu={(event) => event.preventDefault()}>
              {props.controls}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
