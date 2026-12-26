import { calendarWeek, formatAltitude, formatPoints, formatScore, type PracticeSnapshot } from "../game/practice.js";
import { t } from "../i18n/index.js";
import { ChallengeMeter, Digits, Icon, LeadMeter, PowerMeter } from "./ui.js";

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
  /** On a prize try: the challenge's name and the score to beat, in place of the weekly one. A ranked run keeps the week's objective. */
  prize?: { title: string; toBeat: number | null; ranked?: boolean } | null;
  /** Runs on this week's board. */
  runCount: number;
  showHint: boolean;
  touch: boolean;
  pops: readonly Pop[];
  combo: number;
  tip: string | null;
  flashPoints: boolean;
  /** Left out while running, so the slope stays clear. */
  onBoard?: () => void;
  onPause?: () => void;
}) {
  const { snap } = props;
  return (
    <div className="hud">
      <div className="hud-left">
        <div className="hud-challenge">
          <img className="challenge-emblem" src="/art/runner/emblem.webp" alt="" />
          <div className="challenge-copy">
            <p className="challenge-label">
              {props.prize ? snap.modifierName : t("weeklyChallenge")}
              {props.prize ? (
                <span className="practice-tag prize-tag">{t(props.prize.ranked ? "rankedTag" : "prizeTag")}</span>
              ) : null}
              {props.practice ? <span className="practice-tag">{t("practiceTag")}</span> : null}
            </p>
            <p className={props.prize ? "challenge-title challenge-title-long" : "challenge-title"}>
              {props.prize ? props.prize.title : snap.modifierName}
            </p>
            {snap.powerLeft > 0 ? (
              <PowerMeter left={snap.powerLeft} total={snap.powerTicks} />
            ) : props.prize && !props.prize.ranked ? (
              <LeadMeter points={snap.points} toBeat={props.prize.toBeat} />
            ) : (
              <ChallengeMeter snap={snap} />
            )}
          </div>
        </div>
        {props.onBoard ? (
          <button type="button" className="hud-board" onClick={props.onBoard}>
            <Icon name="medal" />
            <span>
              <strong>{t("weeklyBoard")}</strong>
              <small>
                {t("week")} {calendarWeek(snap.week)} ·{" "}
                {props.runCount === 0 ? "no runs yet" : props.runCount === 1 ? "1 run" : `${props.runCount} runs`}
              </small>
            </span>
          </button>
        ) : null}
      </div>

      <div className="hud-right">
        <div className={`hud-points${props.flashPoints ? " flash" : ""}`}>
          <p className="points-label">{t("points")}</p>
          <p className="points-value">
            <Digits text={formatPoints(snap.points)} />
          </p>
          <p className="points-row">
            <span className="points-best">
              {t("best")} <Digits text={formatScore(props.best)} />
            </span>
            <span className="points-alt">
              <Icon name="peak" />
              <span className="sr-only">{t("altitude")}</span>
              <Digits text={formatAltitude(snap.distanceM)} />
            </span>
          </p>
        </div>
        {props.onPause ? (
          <button type="button" className="hud-pause" onClick={props.onPause} aria-label={t("pause")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 6v12M16 6v12" />
            </svg>
          </button>
        ) : null}
      </div>

      {props.combo >= 2 ? (
        <p className="hud-combo" key={props.combo} aria-label={`Near-miss combo ${props.combo}`}>
          x{props.combo}
        </p>
      ) : null}

      {props.pops.map((pop) => (
        <p
          key={pop.id}
          className={`hud-pop pop-${pop.tone}`}
          style={{ left: `clamp(78px, ${pop.x * 100}%, calc(100% - 78px))`, top: `${pop.y * 100}%` }}
          aria-hidden="true"
        >
          {pop.text}
        </p>
      ))}

      <div role="status">{props.tip ? <p className="hud-tip">{props.tip}</p> : null}</div>

      {props.showHint ? <p className="hud-hint">{props.touch ? t("hintTouch") : t("hintKeyboard")}</p> : null}
    </div>
  );
}
