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
    text: `I reached ledge ${input.ledge}. Can you beat my ghost?`,
    url: card.url,
  });
}
