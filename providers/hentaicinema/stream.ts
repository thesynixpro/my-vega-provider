import type { Stream } from "../types";

/** Disabled by default (adult site, out of scope). Never resolves or returns any stream. */
export async function getStream(_params: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: unknown;
  isDownload?: boolean;
}): Promise<Stream[]> {
  return [];
}
