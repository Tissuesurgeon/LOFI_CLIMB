import type { Device } from "../device/types.js";

export function xIntent(text: string, url: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

export async function shareClimb(input: {
  ledge: number;
  post: () => Promise<{ url: string }>;
  share: Device["share"];
}): Promise<"shared" | "copied" | "failed"> {
  const card = await input.post();
  return input.share({
    title: "Lofi's Climb",
    text: `I scored ${input.ledge} points. Can you beat my ghost?`,
    url: card.url,
  });
}

/** Share a practice ghost from a local score, without the server. */
export async function sharePractice(input: {
  points: number;
  url: string;
  share: Device["share"];
}): Promise<"shared" | "copied" | "failed"> {
  return input.share({
    title: "Lofi's Climb",
    text: `I scored ${input.points} points in practice. Can you beat my ghost?`,
    url: input.url,
  });
}

/** Share the day's grid. Friends who open the link land on the same daily climb. */
export async function shareDaily(input: {
  grid: string;
  url: string;
  share: Device["share"];
}): Promise<"shared" | "copied" | "failed"> {
  return input.share({ title: "Lofi's Climb", text: input.grid, url: input.url });
}
