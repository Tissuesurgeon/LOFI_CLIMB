import { isNearMiss } from "@lofi/sdk";
import { t } from "../i18n/index.js";

export function ResultCashOut(props: { banked: number; best: number; upgraded: boolean }) {
  const fresh = props.banked >= props.best && props.banked > 0;
  return (
    <section>
      <h1>{props.banked} m</h1>
      <p>{fresh ? t("newBest") : `+${props.banked} m on this run`}</p>
      {props.upgraded ? <p>Your badge can move up.</p> : null}
      <button type="button" aria-label={t("climbAgain")}>{t("climbAgain")}</button>
      <button type="button" aria-label={t("shareClimb")}>{t("shareClimb")}</button>
    </section>
  );
}

export function ResultAvalanche(props: { ledge: number; best: number }) {
  return (
    <section>
      <h1>Down the slope</h1>
      {isNearMiss(props.ledge, props.best) ? <p>{t("nearMiss")}</p> : null}
      <p>{`Ledge ${props.ledge} · Best ${props.best}`}</p>
      <button type="button">{t("climbAgain")}</button>
    </section>
  );
}

export function OutOfRuns() {
  return (
    <section>
      <h1>{t("outOfRuns")}</h1>
      <button type="button">{t("remind")}</button>
    </section>
  );
}
