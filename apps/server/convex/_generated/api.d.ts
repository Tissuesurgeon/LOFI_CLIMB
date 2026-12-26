/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as chain from "../chain.js";
import type * as challenges from "../challenges.js";
import type * as checker from "../checker.js";
import type * as crons from "../crons.js";
import type * as env from "../env.js";
import type * as indexer from "../indexer.js";
import type * as jobs from "../jobs.js";
import type * as limits from "../limits.js";
import type * as model from "../model.js";
import type * as ranked from "../ranked.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  chain: typeof chain;
  challenges: typeof challenges;
  checker: typeof checker;
  crons: typeof crons;
  env: typeof env;
  indexer: typeof indexer;
  jobs: typeof jobs;
  limits: typeof limits;
  model: typeof model;
  ranked: typeof ranked;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
