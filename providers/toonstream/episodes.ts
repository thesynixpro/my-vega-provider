import type { ProviderContext, EpisodeLink } from "../types";

const BASE_URL = "https://toonstream.us";
function cleanText(value: unknown): string { return String(value || "").replace(/\s+/g, " ").trim(); }
function isSiteUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "toonstream.us" || host.endsWith(".toonstream.us");
  } catch (_error) { return false; }
}

export const getEpisodes = async function ({ url, providerContext }: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  if (!providerContext || !isSiteUrl(url)) return [];
  try {
    const response = await providerContext.axios.get(url, {
      headers: { ...(providerContext.commonHeaders || {}), Accept: "text/html,*/*;q=0.8", Referer: BASE_URL + "/home" },
      timeout: 15000,
    });
    const html = typeof response.data === "string" ? response.data : String(response.data || "");
    const $ = providerContext.cheerio.load(html);
    const result: EpisodeLink[] = [];
    const seen: Record<string, boolean> = {};
    const selectors = ".eplister a[href], .episodelist a[href], .episodes a[href], .episode-list a[href], .episodes-list a[href], .ep-list a[href], .ep-item a[href], a[href*='/episode/'], a[href*='/episodes/']";
    $(selectors).each((_index: number, element: any) => {
      const anchor = $(element);
      const raw = String(anchor.attr("href") || "").trim();
      if (!raw) return;
      let link = "";
      try { link = new URL(raw, url).toString(); } catch (_error) { return; }
      if (!isSiteUrl(link) || link === url || seen[link]) return;
      const title = cleanText(anchor.attr("title") || anchor.text());
      if (!title || /^(watch|play|view|download)$/i.test(title)) return;
      if (!/(episode|ep\.?\s*\d+|s\d+\s*e\d+|season\s*\d+)/i.test(title + " " + link)) return;
      seen[link] = true;
      result.push({ title, link });
    });
    return result.slice(0, 250);
  } catch (_error) {
    return [];
  }
};
