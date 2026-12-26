import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("read contest events", { minutes: 1 }, internal.indexer.pull, {});
crons.interval("open rounds, check scores and pay", { minutes: 1 }, internal.checker.run, {});
crons.interval("follow the SUI price", { hours: 1 }, internal.price.update, {});
crons.interval("drop old sign-in codes", { hours: 6 }, internal.auth.tidy, {});

export default crons;
