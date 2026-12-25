import { challengeProblem, formatTestnetSui, parseTestnetSui, PRIZE_LIMITS, shares, SPLITS, type NewChallenge } from "@lofi/sdk";
import { MODIFIERS } from "@lofi/sim";
import { useId, useState, type FormEvent } from "react";
import { t } from "../i18n/index.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const OPEN_FOR = [
  [15 * MIN, "15 minutes"],
  [HOUR, "1 hour"],
  [6 * HOUR, "6 hours"],
  [DAY, "1 day"],
  [3 * DAY, "3 days"],
  [7 * DAY, "1 week"],
] as const;
const CHECK_FOR = [
  [10 * MIN, "10 minutes"],
  [HOUR, "1 hour"],
  [6 * HOUR, "6 hours"],
  [DAY, "1 day"],
] as const;
const TRIES = [1, 2, 3, 5, 10, 20] as const;

const PROBLEM = { title: "prizeBadTitle", prize: "prizeBadPrize", time: "prizeBadTime", split: "prizeBadTime", tries: "prizeBadTime" } as const;

/** The form that sets a challenge. `onSend` opens the wallet. */
export function CreateChallenge(props: {
  me: string | null;
  busy: boolean;
  connect: React.ReactNode;
  onSend: (challenge: NewChallenge) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState("");
  const [prize, setPrize] = useState("0.1");
  const [places, setPlaces] = useState(3);
  const [modifier, setModifier] = useState(0);
  const [tries, setTries] = useState(3);
  const [openFor, setOpenFor] = useState<number>(DAY);
  const [checkFor, setCheckFor] = useState<number>(HOUR);
  const [problem, setProblem] = useState<keyof typeof PROBLEM | null>(null);
  const prizeMist = parseTestnetSui(prize);
  const split = SPLITS[places]!;

  function submit(event: FormEvent) {
    event.preventDefault();
    const now = Date.now();
    const next: NewChallenge = {
      title: title.trim(),
      prizeMist: prizeMist ?? 0n,
      split,
      modifier,
      tries,
      endMs: now + openFor,
      checkMs: checkFor,
    };
    const found = challengeProblem(next, now);
    setProblem(found);
    if (!found) props.onSend(next);
  }

  const select = (name: string, label: string, value: number, set: (n: number) => void, options: readonly (readonly [number, string])[]) => (
    <label className="field" htmlFor={`${id}-${name}`}>
      <span>{label}</span>
      <select id={`${id}-${name}`} value={value} onChange={(e) => set(Number(e.target.value))}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form className="prize-form" onSubmit={submit} onChange={() => setProblem(null)} noValidate>
      <div className="board-body prize-body">
        <div className="fields">
          <label className="field field-wide" htmlFor={`${id}-title`}>
            <span>{t("prizeFormTitle")}</span>
            <input
              id={`${id}-title`}
              value={title}
              maxLength={PRIZE_LIMITS.maxTitleBytes}
              placeholder={t("prizeFormTitleHint")}
              autoComplete="off"
              aria-invalid={problem === "title"}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field" htmlFor={`${id}-prize`}>
            <span>{t("prizeFormPrize")}</span>
            <input
              id={`${id}-prize`}
              value={prize}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={problem === "prize"}
              onChange={(e) => setPrize(e.target.value)}
            />
          </label>
          {select("places", t("prizeFormPlaces"), places, setPlaces, [1, 2, 3, 4, 5].map((n) => [n, String(n)] as const))}
          {select("trail", t("prizeFormCondition"), modifier, setModifier, MODIFIERS.map((m, i) => [i, m.name] as const))}
          {select("tries", t("prizeFormTries"), tries, setTries, TRIES.map((n) => [n, String(n)] as const))}
          {select("open", t("prizeFormEnds"), openFor, setOpenFor, OPEN_FOR)}
          {select("check", t("prizeFormCheck"), checkFor, setCheckFor, CHECK_FOR)}
        </div>
        {prizeMist ? (
          <ol className="split" aria-label={t("prizeFormPlaces")}>
            {shares(prizeMist, split).map((mist, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                <strong>{formatTestnetSui(mist, 4)}</strong>
              </li>
            ))}
          </ol>
        ) : null}
        <p className="prize-quiet">{t("prizeFormNote")}</p>
      </div>
      {problem ? (
        <p className="prize-error" role="alert">
          {t(PROBLEM[problem])}
        </p>
      ) : null}
      {props.me ? (
        <button type="submit" className="primary-btn" disabled={props.busy}>
          {props.busy ? t("prizeApprove") : t("prizeFormSend")}
        </button>
      ) : (
        props.connect
      )}
    </form>
  );
}
