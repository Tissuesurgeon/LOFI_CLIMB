import type { Transaction } from "@mysten/sui/transactions";

type Command = ReturnType<Transaction["getData"]>["commands"][number];

/** Dev check: one climb, and only TransferObjects or MergeCoins may follow it. */
export function assertRandomSafe(tx: Transaction): void {
  const commands = tx.getData().commands;
  let seenClimb = false;
  for (const command of commands) {
    if (isClimb(command)) {
      if (seenClimb) throw new Error("a transaction can contain only one climb");
      seenClimb = true;
      continue;
    }
    if (seenClimb && command.$kind !== "TransferObjects" && command.$kind !== "MergeCoins") {
      throw new Error(`only TransferObjects or MergeCoins may follow climb, found ${command.$kind}`);
    }
  }
}

export function commandOrder(tx: Transaction): string[] {
  return tx.getData().commands.map((command) => {
    if (command.$kind === "MoveCall") return `${command.MoveCall.module}::${command.MoveCall.function}`;
    return command.$kind;
  });
}

function isClimb(command: Command): boolean {
  return command.$kind === "MoveCall" && command.MoveCall.module === "run" && command.MoveCall.function === "climb";
}
