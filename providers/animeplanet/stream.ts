import type { Stream } from "../types";

/**
 * Anime-Planet is a metadata database. Its pages contain no self-hosted or
 * officially linked stream URLs, so this adapter never fabricates one. It
 * returns a single explicit reference to the source page and nothing else.
 */
export const getStream = async function ({
  link,
  isDownload,
}: {
  link: string;
  type: string;
  providerContext: any;
  isDownload?: boolean;
}): Promise<Stream[]> {
  // A metadata database has nothing to download.
  if (isDownload) return [];

  const raw = String(link || "").trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch (_error) {
    return [];
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return [];
  const host = url.hostname.toLowerCase();
  if (host !== "anime-planet.com" && !host.endsWith(".anime-planet.com")) return [];

  return [
    {
      server: "Anime-Planet",
      link: url.toString(),
      type: "webview",
      tag: "Metadata reference only. Anime-Planet does not host or link a playable stream for this entry.",
    },
  ];
};
[exit code: 0]