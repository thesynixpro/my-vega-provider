import type { Stream } from "../types";

/** Disabled provider: its player is assembled client-side and no plain media URL is exposed. */
export async function getStream(_params: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: unknown;
  isDownload?: boolean;
}): Promise<Stream[]> {
  return [];
}
