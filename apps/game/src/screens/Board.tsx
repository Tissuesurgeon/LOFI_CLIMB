import { msUntilNextWeek } from "@lofi/sim";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { calendarWeek, formatAltitude, formatScore, type BoardRow } from "../game/practice.js";
import { agoText, leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { Icon } from "./ui.js";

const TABS = [
  ["week", "tabWeek"],
  ["mine", "tabMine"],
] as const;
export type BoardTab = (typeof TABS)[number][0];
type Tab = BoardTab;

const PODIUM = [2, 1, 3] as const;

function rowName(row: BoardRow): string {
  if (row.kind === "daily") return row.name;
  return t("practiceTag");
}

function Details(props: { row: BoardRow; now: number }) {
  const { row, now } = props;
  const parts = [
    ...(row.distanceM === undefined ? [] : [formatAltitude(row.distanceM)]),
    ...(row.latest ? [t("thisRun")] : row.at === undefined ? [] : [agoText(row.at, now)]),
  ];
  if (parts.length === 0) return null;
  return (
    <span className="board-detail">
      {parts.map((part, i) => (
        // Each part stays whole, so a narrow step breaks between them.
        <span key={i}>
          {part}
          {i < parts.length - 1 ? " · " : ""}
        </span>
      ))}
    </span>
  );
}

function Podium(props: { rows: BoardRow[]; now: number }) {
  return (
    <ol className="podium">
      {PODIUM.map((place) => {
        const row = props.rows[place - 1];
        return (
          <li key={place} value={place} className={`podium-${place}${row?.latest ? " latest" : ""}${row ? "" : " empty"}`}>
            {row ? <img className="podium-yeti" src="/art/runner/lofi-sit.webp" alt="" /> : null}
            <div className="podium-step">
              <span className="podium-place" aria-hidden="true">
                {place}
              </span>
              <strong className="podium-score">{row ? formatScore(row.points) : "–"}</strong>
              {row ? (
                <>
                  <span className="podium-name">{rowName(row)}</span>
                  <Details row={row} now={props.now} />
                </>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The weekly board: everyone's ranked runs from the server, and your own runs on this device. */
export function Board(props: { start?: BoardTab; title: string; week: number; rows: BoardRow[]; live?: ReactNode; onClose: () => void }) {
  // Without a server there is only this device's list, so no tabs.
  const tabs = props.live !== undefined;
  const [tab, setTab] = useState<Tab>(tabs ? (props.start ?? "week") : "mine");
  const [now] = useState(() => Date.now());
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const closeRef = useRef<HTMLButtonElement>(null);
  // Focus comes into the board, and goes back to the button that opened it.
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  function onTabKey(event: KeyboardEvent) {
    const at = TABS.findIndex(([id]) => id === tab);
    const last = TABS.length - 1;
    const to =
      event.key === "ArrowRight" ? (at === last ? 0 : at + 1)
      : event.key === "ArrowLeft" ? (at === 0 ? last : at - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : -1;
    if (to < 0) return;
    event.preventDefault();
    const next = TABS[to]![0];
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  const note = props.rows.length === 0 ? t("boardEmpty") : null;

  return (
    <div className="board-overlay">
      <div className="board-evening" aria-hidden="true" />
      <section className="panel board-panel" role="dialog" aria-modal="true" aria-label={t("weeklyBoard")}>
        <header className="board-head">
          <div>
            <h2>{t("weeklyBoard")}</h2>
            <p className="board-meta">
              <span className="chip">
                {t("week")} {calendarWeek(props.week)}
              </span>
              {tab === "mine" ? <span className="chip chip-blue">{props.title}</span> : null}
              <span className="board-reset">
                <Icon name="clock" />
                {t("resetsIn")} {leftText(msUntilNextWeek(now))}
              </span>
            </p>
          </div>
          <button ref={closeRef} type="button" className="icon-btn" onClick={props.onClose} aria-label={t("close")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        {tabs ? <div className="tabs tabs-2" role="tablist" aria-label={t("weeklyBoard")} onKeyDown={onTabKey}>
          {TABS.map(([id, label]) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              type="button"
              role="tab"
              id={`board-tab-${id}`}
              aria-controls="board-body"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
            >
              {t(label)}
            </button>
          ))}
        </div> : null}
        <div className="board-body" id="board-body" {...(tabs ? { role: "tabpanel", "aria-labelledby": `board-tab-${tab}` } : {})}>
          {tab === "week" ? (
            props.live
          ) : note ? (
            <div className="board-note">
              <img src="/art/runner/lofi-sit.webp" alt="" />
              <p>{note}</p>
            </div>
          ) : (
            <div className="board-runs">
              <Podium rows={props.rows} now={now} />
              {props.rows.length > 3 ? (
                <ol className="board-list" start={4}>
                  {props.rows.slice(3).map((row) => (
                    <li key={row.place} className={row.latest ? "latest" : undefined}>
                      <span className="board-place">{row.place}</span>
                      <span className={`tag tag-${row.kind}`}>{rowName(row)}</span>
                      <Details row={row} now={now} />
                      <strong className="board-score">{formatScore(row.points)}</strong>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          )}
        </div>
        <p className="board-foot">
          {tab === "week" ? t("rankedBody") : `${t("yourRuns")} · ${t("boardFoot")}`}
        </p>
      </section>
    </div>
  );
}
