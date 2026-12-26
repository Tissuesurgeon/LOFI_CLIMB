/** The one connection to the server, shared by the prize screens and the live board. */
import { ConvexProvider, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";

let client: ConvexReactClient | null = null;

export function Server(props: { children: ReactNode }) {
  client ??= new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);
  return <ConvexProvider client={client}>{props.children}</ConvexProvider>;
}
