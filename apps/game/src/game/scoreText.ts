/** Small wording helpers for the board and the run-over card. */
import { closestCall, type CloseInput, type CloseKind } from "./closeCall.js";
import { formatScore } from "./practice.js";
import { t } from "../i18n/index.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "just now", "5 min ago", "2 h ago", "3 d ago". */
export function agoText(at: number, now: number): string {
  const gap = Math.max(0, now - at);
  if (gap < MIN) return t("justNow");
  if (gap < HOUR) return `${Math.floor(gap / MIN)} min ago`;
  if (gap < DAY) return `${Math.floor(gap / HOUR)} h ago`;
  return `${Math.floor(gap / DAY)} d ago`;
}

/** Time left, in its two largest units: "3 d 4 h", "4 h 12 min", "12 min". */
export function leftText(ms: number): string {
  const gap = Math.max(MIN, ms);
  const d = Math.floor(gap / DAY);
  const h = Math.floor((gap % DAY) / HOUR);
  const m = Math.floor((gap % HOUR) / MIN);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

/** The challenge label without its leading target number, which the meter shows. */
export function challengeRest(label: string, target: number): string {
  const lead = String(target);
  return label.startsWith(lead) ? label.slice(lead.length).trim() : label;
}

export interface RibbonText {
  tone: "gold" | "green" | "ice";
  text: string;
  /** Set when the line comes from `closestCall`. */
  close?: CloseKind;
}

/** How the run did against a friend's ghost. */
export function raceText(points: number, rival: number): string {
  if (points > rival) return `${t("beatFriend")} ${formatScore(points - rival)} pts!`;
  return points === rival ? t("tiedFriend") : `${formatScore(rival - points)} pts ${t("shortOfFriend")}`;
}

/** The one headline of a finished run: beating a friend, then a new best, then how close it came. */
export function runRibbon(input: CloseInput & { rivalPoints?: number }): RibbonText | null {
  const rival = input.rivalPoints;
  if (rival !== undefined && input.points > rival) {
    return { tone: "green", text: raceText(input.points, rival) };
  }
  if (input.newBest) return { tone: "gold", text: t("newBest") };
  if (input.daily?.improved) return { tone: "gold", text: t("dailyBest") };
  if (rival !== undefined) {
    return { tone: "ice", text: raceText(input.points, rival) };
  }
  const close = closestCall(input);
  return close ? { tone: "ice", text: close.text, close: close.kind } : null;
}
