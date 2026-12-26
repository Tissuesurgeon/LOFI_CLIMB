/** Small pieces shared by the HUD, the board and the cards. */
import { useEffect, useState, type ReactNode } from "react";
import { challengeRest } from "../game/scoreText.js";
import type { PracticeSnapshot } from "../game/practice.js";
import { t } from "../i18n/index.js";

/** A number whose digits all take the same width, so it does not shake as it counts. */
export function Digits(props: { text: string; className?: string }) {
  return (
    <span className={props.className ? `digits ${props.className}` : "digits"}>
      <span className="sr-only">{props.text}</span>
      <span aria-hidden="true">
        {[...props.text].map((ch, i) => (
          <span key={props.text.length - i} className={ch >= "0" && ch <= "9" ? "digit" : "digit-sep"}>
            {ch}
          </span>
        ))}
      </span>
    </span>
  );
}

const COUNT_MS = 550;

/** Counts up to `value` once, then stays there. Shows it at once when `still` is set. */
export function useCountUp(value: number, still: boolean): number {
  const [share, setShare] = useState(still ? 1 : 0);
  useEffect(() => {
    if (still) {
      setShare(1);
      return;
    }
    let frame = 0;
    const from = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - from) / COUNT_MS));
      setShare(1 - (1 - k) ** 3);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, still]);
  return Math.round(value * share);
}

const INK = "#0d2142";
const ICONS = {
  peak: (
    <>
      <path d="M2 20 9.5 5l4 7 2-3L22 20z" fill="#8fbfe8" />
      <path d="m9.5 5 3 5.4-1.8 1.4-1.5-1.3-2 1z" fill="#fff" />
    </>
  ),
  ball: (
    <>
      <circle cx="12" cy="12" r="9" fill="#e6f2fd" />
      <path d="M7 9.5h.01M14 7.5h.01M10 15h.01M16 14h.01" />
    </>
  ),
  near: (
    <>
      <path d="M3 8h8M2 12h7M3 16h8" />
      <circle cx="16.5" cy="12" r="5" fill="#ffd34d" />
    </>
  ),
  flake: <path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5" stroke="#2c74b3" />,
  medal: (
    <>
      <path d="M7 2h4l2 6H9zM13 2h4l-2 6h-4z" fill="#8fbfe8" />
      <circle cx="12" cy="15" r="7" fill="#ffd34d" />
      <path d="m12 11.3 1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z" fill="#fff" stroke="none" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" fill="#fff" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  star: <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.2-5.9 3.2 1.2-6.5L2.5 9.4l6.6-.9z" fill="#ffd34d" />,
} as const;
export type IconName = keyof typeof ICONS;

export function Icon(props: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke={INK}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[props.name]}
    </svg>
  );
}

/** A tile: icon, number, and what the number is. */
export function Stat(props: { icon: IconName; value: string; label: string }) {
  return (
    <div className="stat">
      <Icon name={props.icon} />
      <dd className="stat-value">{props.value}</dd>
      <dt className="stat-label">{props.label}</dt>
    </div>
  );
}

export function Ribbon(props: { tone: "gold" | "green" | "ice"; children: ReactNode; className?: string; kind?: string }) {
  return (
    <p className={`ribbon ribbon-${props.tone}${props.className ? ` ${props.className}` : ""}`} data-kind={props.kind}>
      <span>{props.children}</span>
    </p>
  );
}

/** This week's challenge as a bar and "3/5 owls dodged". */
export function ChallengeMeter(props: { snap: PracticeSnapshot }) {
  const { objectiveProgress: got, objectiveTarget: target, objectiveLabel, modifierName } = props.snap;
  const share = Math.min(1, got / Math.max(1, target));
  const rest = challengeRest(objectiveLabel, target);
  return (
    <div className={share >= 1 ? "meter meter-done" : "meter"}>
      <div
        className="meter-track"
        role="progressbar"
        aria-label={`${modifierName}: ${rest}`}
        aria-valuenow={Math.min(got, target)}
        aria-valuemin={0}
        aria-valuemax={target}
      >
        <span style={{ width: `${share * 100}%` }} />
      </div>
      <p className="meter-text">
        {share >= 1 ? t("challengeDone") : `${got.toLocaleString("en-US")}/${target.toLocaleString("en-US")} ${rest}`}
      </p>
    </div>
  );
}

/** The ice star's power running down. It takes the challenge bar's place, so it covers nothing new. */
export function PowerMeter(props: { left: number; total: number }) {
  const seconds = Math.ceil(props.left / 60);
  return (
    <div className="meter meter-power">
      <div
        className="meter-track"
        role="progressbar"
        aria-label={t("power")}
        aria-valuenow={seconds}
        aria-valuemin={0}
        aria-valuemax={Math.ceil(props.total / 60)}
      >
        <span style={{ width: `${Math.min(1, props.left / Math.max(1, props.total)) * 100}%` }} />
      </div>
      <p className="meter-text">
        <Icon name="star" /> {t("power")} <Digits text={`${seconds} s`} />
      </p>
    </div>
  );
}

/** How close a prize try is to first place. */
export function LeadMeter(props: { points: number; toBeat: number | null }) {
  const goal = (props.toBeat ?? 0) + 1;
  const leads = props.points >= goal;
  return (
    <div className={leads ? "meter meter-done" : "meter"}>
      <div
        className="meter-track"
        role="progressbar"
        aria-label={t("prizeToBeat")}
        aria-valuenow={Math.min(props.points, goal)}
        aria-valuemin={0}
        aria-valuemax={goal}
      >
        <span style={{ width: `${Math.min(1, props.points / goal) * 100}%` }} />
      </div>
      <p className="meter-text">{props.toBeat === null ? t("prizeNobody") : leads ? t("prizeLeading") : `${(goal - props.points).toLocaleString("en-US")} ${t("prizeToLead")}`}</p>
    </div>
  );
}
