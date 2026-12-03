import type { ProviderContext, EpisodeLink } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const DEFAULT_BASE = "https://hindidubanime.com";
const HOST = "hindidubanime.com";

function episodeNumber(value: string): number {
  const match = String(value || "").match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

export const getEpisodes = async function ({
  url,
  providerContext,
}: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  if (!providerContext) return [];
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const pageUrl = absUrl(String(url || ""), settings.baseUrl);
  if (!pageUrl || !isHost(pageUrl, HOST)) return [];

  try {
    const html = await getHtml(providerContext, pageUrl, settings.timeoutMs);
    const $ = providerContext.cheerio.load(html);
    const episodes: EpisodeLink[] = [];
    const seen: Record<string, boolean> = {};

    $(".episode-list-display-box.episode-list-item, a.episode-list-item").each((_index: number, element: any) => {
      const node = $(element);
      const href = absUrl(node.attr("href"), pageUrl);
      if (!href || !isHost(href, HOST) || seen[href]) return;
      const titleText = clean(node.find(".episode-list-item-title").text());
      const numText = clean(node.attr("data-episode-search-query")) || clean(node.find(".episode-list-item-number").text());
      const num = episodeNumber(numText);
      const title = titleText || (num ? "Episode " + num : "Episode");
      seen[href] = true;
      episodes.push({ title: title, link: href });
    });

    episodes.sort((a, b) => episodeNumber(a.title) - episodeNumber(b.title));
    if (episodes.length) return episodes;

    // Fall back to the page's own previous/next episode navigation.
    $(".episode-navigation a[href]").each((_index: number, element: any) => {
      const href = absUrl($(element).attr("href"), pageUrl);
      if (!href || !isHost(href, HOST) || seen[href]) return;
      seen[href] = true;
      episodes.push({ title: clean($(element).text()) || "Episode", link: href });
    });
    return episodes;
  } catch (_error) {
    return [];
  }
};
