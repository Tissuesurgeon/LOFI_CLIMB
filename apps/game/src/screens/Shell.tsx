import type { ReactNode } from "react";

/** Kept for older screen tests; the live shell is `GameShell`. */
export function Shell(props: { children: ReactNode; wide?: ReactNode }) {
  return (
    <div className="stage">
      <main>{props.children}</main>
      <aside className="side">{props.wide}</aside>
    </div>
  );
}
