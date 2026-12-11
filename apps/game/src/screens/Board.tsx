import { calendarWeek, formatPoints, type BoardRow } from "../game/practice.js";
import { t } from "../i18n/index.js";
import { useState } from "react";

export function Board(props: {
  title: string;
  week: number;
  rows: BoardRow[];
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"week" | "crew" | "season">("week");
  const podium = props.rows.slice(0, 3);
  const rest = props.rows.slice(3);
  const order: BoardRow[] = [podium[1], podium[0], podium[2]].filter((row): row is BoardRow => Boolean(row));
  return (
    <div className="board-overlay">
      <div className="board-evening" aria-hidden="true" />
      <section className="panel board-panel" role="dialog" aria-label={t("weeklyBoard")}>
        <header className="board-head">
          <h2>
            {t("weeklyBoard")} · Week {calendarWeek(props.week)}
          </h2>
          <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="board-sub">
          <span className="board-chip">{props.title}</span>
          <p className="board-meta">resets Monday 00:00 UTC</p>
        </div>
        <nav className="board-tabs" aria-label="Board filters">
          {([
            ["week", "This week"],
            ["crew", "Crew"],
            ["season", "Season"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? "active" : undefined}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        {tab === "crew" ? (
          <p className="board-note">No crew yet. Practice scores stay on this device.</p>
        ) : null}
        {tab === "season" ? (
          <p className="board-note">A season is four weeks. Season scores show up with ranked runs.</p>
        ) : null}
        {tab === "week" && props.rows.length === 0 ? (
          <p className="board-note">No runs yet. Finish a practice climb and the score shows up here.</p>
        ) : null}
        {order.length >= 1 && tab === "week" ? (
          <ol className="board-podium">
            {order.map((row, index) => {
              const place = props.rows.indexOf(row) + 1;
              return (
                <li key={`p-${place}-${row.points}-${index}`} className={`podium-${place}${row.you ? " you" : ""}`}>
                  <img className="podium-yeti" src="/art/runner/lofi-sit.webp" alt="" />
                  <span className="podium-block">
                    <span className="podium-place">{place}. {row.name}</span>
                    <span className="podium-pts">{formatPoints(row.points)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}
        {tab === "week" ? (
        <ol className="board-list" start={4}>
          {rest.map((row, i) => (
            <li key={`${row.name}-${i}`} className={row.you ? "you" : undefined}>
              <span>
                #{i + 4} {row.name}
              </span>
              <span className="board-pts">{formatPoints(row.points)}</span>
            </li>
          ))}
        </ol>
        ) : null}
        <p className="board-foot">Practice board · local scores</p>
      </section>
    </div>
  );
}
