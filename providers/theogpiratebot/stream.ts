import type { Stream } from "../types";

/** Disabled SPA-only provider. It hands playback to third parties and exposes nothing playable here. */
export async function getStream(_params: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: unknown;
  isDownload?: boolean;
}): Promise<Stream[]> {
  return [];
}
