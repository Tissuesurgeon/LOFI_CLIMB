import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("read prize events", { minutes: 1 }, internal.indexer.pull, {});
crons.interval("read ranked events", { minutes: 1 }, internal.indexer.pullRanked, {});
crons.interval("check scores and pay prizes", { minutes: 1 }, internal.checker.run, {});
crons.interval("drop old sign-in codes", { hours: 6 }, internal.auth.tidy, {});

export default crons;
