import { formatTestnetSui } from "@lofi/sdk";
import { MODIFIERS } from "@lofi/sim";
import { leftText } from "../game/scoreText.js";
import { t } from "../i18n/index.js";
import { phaseOf } from "../prize/prizeRun.js";
import { Icon } from "./ui.js";

export interface ChallengeSummary {
  id: string;
  creator: string;
  title: string;
  prizeMist: string;
  split: number[];
  modifier: number;
  tries: number;
  endMs: number;
  checkUntilMs: number;
  state: "open" | "paid" | "cancelled";
}

/** "Ends in 2 h 5 min", "Pays out in 40 min", "Paid out". */
export function whenText(c: ChallengeSummary, now: number): string {
  const phase = phaseOf(c, now);
  if (phase === "open") return `${t("prizeEndsIn")} ${leftText(c.endMs - now)}`;
  if (phase === "checking") {
    return now < c.checkUntilMs ? `${t("prizePaysIn")} ${leftText(c.checkUntilMs - now)}` : t("prizePaysSoon");
  }
  return phase === "paid" ? t("prizePaid") : t("prizeCancelled");
}

export type ListTab = "open" | "paid";

/** The list of challenges. `rows` is undefined while it loads. */
export function Challenges(props: {
  tab: ListTab;
  onTab: (tab: ListTab) => void;
  rows: ChallengeSummary[] | undefined;
  now: number;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const { rows } = props;
  return (
    <>
      <div className="tabs tabs-2" role="group" aria-label={t("prizeTitle")}>
        {(["open", "paid"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={props.tab === id} onClick={() => props.onTab(id)}>
            {t(id === "open" ? "prizeOpenTab" : "prizePaidTab")}
          </button>
        ))}
      </div>
      <div className="board-body prize-body">
        {rows === undefined ? <p className="prize-quiet">{t("prizeLoading")}</p> : null}
        {rows?.length === 0 ? (
          <div className="board-note">
            <img src="/art/runner/lofi-sit.webp" alt="" />
            <p>{t(props.tab === "open" ? "prizeNoneOpen" : "prizeNonePaid")}</p>
          </div>
        ) : null}
        {rows && rows.length > 0 ? (
          <ul className="prize-list">
            {rows.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => props.onOpen(c.id)}>
                  <span className="prize-list-main">
                    <strong>{c.title}</strong>
                    <span className="prize-list-meta">
                      <span className="chip">{MODIFIERS[c.modifier]?.name}</span>
                      <span>{whenText(c, props.now)}</span>
                    </span>
                  </span>
                  <span className="prize-amount">
                    <Icon name="medal" />
                    <strong>{formatTestnetSui(BigInt(c.prizeMist))}</strong>
                    <small>testnet SUI</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <button type="button" className="primary-btn" onClick={props.onCreate}>
        {t("prizeCreate")}
      </button>
    </>
  );
}
