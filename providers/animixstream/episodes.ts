import type { ProviderContext, EpisodeLink } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const DEFAULT_BASE = "https://animixstream.com";
const HOST = "animixstream.com";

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

    $(".ep-grid a.ep-btn, a.ep-btn[data-ep]").each((_index: number, element: any) => {
      const node = $(element);
      const href = absUrl(node.attr("href"), pageUrl);
      if (!href || !isHost(href, HOST) || seen[href]) return;
      const num = episodeNumber(clean(node.attr("data-ep")) || clean(node.text()));
      seen[href] = true;
      episodes.push({ title: num ? "Episode " + num : "Episode", link: href });
    });

    episodes.sort((a, b) => episodeNumber(a.title) - episodeNumber(b.title));
    return episodes;
  } catch (_error) {
    return [];
  }
};
