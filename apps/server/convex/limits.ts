import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

export const limits = new RateLimiter(components.rateLimiter, {
  /** Per transaction digest, and for everyone together: these make the server call Sui. */
  refreshOne: { kind: "fixed window", rate: 3, period: MINUTE },
  refreshAll: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 60 },
  nonceAddress: { kind: "fixed window", rate: 10, period: MINUTE },
  signInAll: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 60 },
  name: { kind: "fixed window", rate: 5, period: HOUR },
});
