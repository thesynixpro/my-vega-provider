import type { ProviderContext, EpisodeLink } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const DEFAULT_BASE = "https://hindi-anime.com";
const HOST = "hindi-anime.com";

interface RawEpisode {
  title: string;
  link: string;
  season: number;
  number: number;
  order: number;
}

/**
 * Episode routes look like /watch/<slug>/ep-<season>-<number>. Prefer that
 * shape, then fall back to a bare trailing integer.
 */
function parseNumber(value: string): { season: number; number: number } {
  const seasonMatch = String(value).match(/\/watch\/[^/?#]+\/ep-(\d+)-(\d+)/i);
  if (seasonMatch) return { season: Number(seasonMatch[1]), number: Number(seasonMatch[2]) };
  const plain = String(value).match(/\/watch\/[^/?#]+\/ep-?(\d+)/i);
  return { season: 0, number: plain ? Number(plain[1]) : 0 };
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
    const rows: RawEpisode[] = [];
    const seen: Record<string, boolean> = {};

    // The detail page server-renders the episodes of the season it opens on, as
    // plain <a href="/watch/.../ep-N-M"> anchors (their label is just the number).
    $("a[href]").each((_index: number, element: any) => {
      const node = $(element);
      const link = absUrl(node.attr("href"), pageUrl);
      if (!link || !isHost(link, HOST) || seen[link]) return;
      if (!/\/watch\/[^/?#]+\/ep-?\d+/i.test(link)) return;

      const parsed = parseNumber(link);
      const attr = clean(node.attr("title"));
      const text = clean(node.text());
      const title =
        attr || (/[a-z]/i.test(text) && text.length > 3 ? text : parsed.number ? "Episode " + parsed.number : "Episode");

      seen[link] = true;
      rows.push({ title: title, link: link, season: parsed.season, number: parsed.number, order: rows.length });
    });

    rows.sort((a, b) => {
      if (a.season !== b.season) return a.season - b.season;
      if (a.number !== b.number) return a.number - b.number;
      return a.order - b.order;
    });

    return rows.map((row) => ({ title: row.title, link: row.link }));
  } catch (_error) {
    return [];
  }
};
