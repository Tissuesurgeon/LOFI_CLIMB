export interface ChainEvent {
  type: string;
  parsedJson?: Record<string, unknown> | null;
}

export interface ClimbedEvent {
  run: string;
  ledge: number;
  altitude: number;
  avalanche: boolean;
  saved: boolean;
  golden: boolean;
}

export interface RunEndedEvent {
  profile: string;
  ledge: number;
  banked: number;
  avalanche: boolean;
  nearBest: boolean;
}

export interface RunStartedEvent {
  profile: string;
  runsLeft: number;
}

export interface BadgeUpgradedEvent {
  profile: string;
  tier: number;
}

export interface StreakUpdatedEvent {
  profile: string;
  count: number;
  freezes: number;
}

export interface MissionClaimedEvent {
  profile: string;
  kind: number;
}

export interface SeasonRolledEvent {
  season: number;
  topPlayers: string[];
  topAltitudes: number[];
  topLedges: number[];
}

function eventsOf(events: ChainEvent[], name: string): Record<string, unknown>[] {
  return events
    .filter((event) => event.type.endsWith(`::events::${name}`))
    .map((event) => event.parsedJson ?? {});
}

function num(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") return Number(value);
  return 0;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function climbedEvents(events: ChainEvent[]): ClimbedEvent[] {
  return eventsOf(events, "Climbed").map((json) => ({
    run: str(json.run),
    ledge: num(json.ledge),
    altitude: num(json.altitude),
    avalanche: Boolean(json.avalanche),
    saved: Boolean(json.saved),
    golden: Boolean(json.golden),
  }));
}

export function runEndedEvents(events: ChainEvent[]): RunEndedEvent[] {
  return eventsOf(events, "RunEnded").map((json) => ({
    profile: str(json.profile),
    ledge: num(json.ledge),
    banked: num(json.banked),
    avalanche: Boolean(json.avalanche),
    nearBest: Boolean(json.near_best),
  }));
}

export function runStartedEvents(events: ChainEvent[]): RunStartedEvent[] {
  return eventsOf(events, "RunStarted").map((json) => ({
    profile: str(json.profile),
    runsLeft: num(json.runs_left),
  }));
}

export function badgeUpgradedEvents(events: ChainEvent[]): BadgeUpgradedEvent[] {
  return eventsOf(events, "BadgeUpgraded").map((json) => ({
    profile: str(json.profile),
    tier: num(json.tier),
  }));
}

export function streakUpdatedEvents(events: ChainEvent[]): StreakUpdatedEvent[] {
  return eventsOf(events, "StreakUpdated").map((json) => ({
    profile: str(json.profile),
    count: num(json.count),
    freezes: num(json.freezes),
  }));
}

export function missionClaimedEvents(events: ChainEvent[]): MissionClaimedEvent[] {
  return eventsOf(events, "MissionClaimed").map((json) => ({
    profile: str(json.profile),
    kind: num(json.kind),
  }));
}

export function seasonRolledEvents(events: ChainEvent[]): SeasonRolledEvent[] {
  return eventsOf(events, "SeasonRolled").map((json) => ({
    season: num(json.season),
    topPlayers: Array.isArray(json.top_players) ? json.top_players.map(str) : [],
    topAltitudes: Array.isArray(json.top_altitudes) ? json.top_altitudes.map(num) : [],
    topLedges: Array.isArray(json.top_ledges) ? json.top_ledges.map(num) : [],
  }));
}
