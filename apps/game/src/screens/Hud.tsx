import { formatAltitude, formatPoints, type PracticeSnapshot } from "../game/practice.js";
import { t } from "../i18n/index.js";

/** A short text that rises from Lofi and fades. Positions are stage fractions. */
export interface Pop {
  id: number;
  text: string;
  x: number;
  y: number;
  tone: "plain" | "near" | "gold" | "milestone";
}

export function Hud(props: {
  snap: PracticeSnapshot;
  best: number;
  practice: boolean;
  rank: number | null;
  showHint: boolean;
  touch: boolean;
  pops: readonly Pop[];
  combo: number;
  tip: string | null;
  flashPoints: boolean;
  onBoard: () => void;
  onPause?: () => void;
}) {
  const { snap } = props;
  const progress = Math.min(1, snap.objectiveProgress / Math.max(1, snap.objectiveTarget));
  const target = String(snap.objectiveTarget);
  const rest = snap.objectiveLabel.startsWith(target)
    ? snap.objectiveLabel.slice(target.length).trim()
    : snap.objectiveLabel;
  return (
    <div className="hud" aria-live="polite">
      <div className="hud-challenge">
        <img className="challenge-emblem" src="/art/runner/emblem.webp" alt="" aria-hidden="true" />
        <div className="challenge-copy">
          <p className="challenge-label">
            {t("weeklyChallenge")}
            {props.practice ? <span className="practice-tag">{t("practiceTag")}</span> : null}
          </p>
          <p className="challenge-title">{snap.modifierName}</p>
          <div
            className="challenge-bar"
            role="progressbar"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${progress * 100}%` }} />
          </div>
          <p className="challenge-progress">
            {snap.objectiveProgress}/{snap.objectiveTarget} {rest}
          </p>
        </div>
      </div>

      <div className="hud-rank" aria-label={props.rank ? `Week ${snap.week % 100} rank #${props.rank}` : `Week ${snap.week % 100}`}>
        <span className="rank-medal" aria-hidden="true" />
        <span>
          Week {snap.week % 100}
          <br />
          {props.rank ? `rank #${props.rank}` : "no runs yet"}
        </span>
      </div>

      <div className={`hud-points${props.flashPoints ? " flash" : ""}`}>
        <p className="points-label">{t("points")}</p>
        <p className="points-value">{formatPoints(snap.points)}</p>
        <p className="points-best">
          {t("best")} {formatPoints(props.best)}
        </p>
        <p className="points-alt">
          {t("altitude")} {formatAltitude(snap.distanceM)}
        </p>
      </div>

      <button type="button" className="hud-board" onClick={props.onBoard}>
        {t("weeklyBoard")}
      </button>

      {props.onPause ? (
        <button type="button" className="hud-pause" onClick={props.onPause} aria-label={t("pause")}>
          <span aria-hidden="true">❚❚</span>
        </button>
      ) : null}

      {props.combo >= 2 ? (
        <p className="hud-combo" key={props.combo} aria-label={`Near-miss combo ${props.combo}`}>
          x{props.combo}
        </p>
      ) : null}

      {props.pops.map((pop) => (
        <p
          key={pop.id}
          className={`hud-pop pop-${pop.tone}`}
          style={{ left: `${pop.x * 100}%`, top: `${pop.y * 100}%` }}
          aria-hidden="true"
        >
          {pop.text}
        </p>
      ))}

      {props.tip ? <p className="hud-tip">{props.tip}</p> : null}

      {props.showHint ? <p className="hud-hint">{props.touch ? t("hintTouch") : t("hintKeyboard")}</p> : null}
    </div>
  );
}
