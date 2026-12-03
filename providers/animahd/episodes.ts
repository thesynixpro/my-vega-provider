import type { ProviderContext, EpisodeLink } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const DEFAULT_BASE = "https://animahd.com";
const HOST = "animahd.com";

interface RawEpisode {
  title: string;
  description: string;
  link: string;
  number: number;
  order: number;
}

/**
 * Episode numbers are published inside the row's file name, e.g.
 * "[ANIMAHD.COM] S1E07 Jobless Reincarnation.mkv". Prefer that pattern, then
 * fall back to the first integer in the value.
 */
function episodeNumber(value: string): number {
  const match = String(value || "").match(/S\d+\s*E(\d+)/i) || String(value || "").match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

function tidyName(value: string): string {
  return clean(value)
    .replace(/\.(?:mkv|mp4|avi|webm|mov)$/i, "")
    .replace(/^\s*\[[^\]]*\]\s*/, "")
    .trim();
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

    // The page renders every season at once and a <select> picks which is shown.
    // Return the season the select defaults to (its first option), which is what
    // the page itself displays on load.
    const seasons: string[] = [];
    $("#animahd-season-filter option").each((_index: number, element: any) => {
      const value = clean($(element).attr("value")) || clean($(element).text());
      if (value && seasons.indexOf(value) < 0) seasons.push(value);
    });
    const defaultSeason = seasons.length ? seasons[0] : "";

    const rows: RawEpisode[] = [];
    const seen: Record<string, boolean> = {};
    $("a.app-ep-row-item[href], .ff-episodes-list a[href]").each((_index: number, element: any) => {
      const node = $(element);
      const link = absUrl(node.attr("href"), pageUrl);
      if (!link || !isHost(link, HOST) || seen[link]) return;

      const season = clean(node.attr("data-season"));
      if (defaultSeason && season && season !== defaultSeason) return;

      const meta = node.find(".gdrive-ep-meta").first();
      const nameNode = meta.length ? meta.find("div").first() : node;
      const rawName = clean(nameNode.text()) || clean(node.attr("title")) || clean(node.text());
      const size = clean(meta.find(".ep-size").text());
      const number = episodeNumber(rawName);
      const title = number ? "Episode " + number : tidyName(rawName) || "Episode";

      seen[link] = true;
      rows.push({ title: title, description: size, link: link, number: number, order: rows.length });
    });

    // Stable order: by parsed episode number, then by the original document order
    // for rows that expose no number.
    rows.sort((a, b) => {
      if (a.number && b.number && a.number !== b.number) return a.number - b.number;
      if (a.number && !b.number) return -1;
      if (!a.number && b.number) return 1;
      return a.order - b.order;
    });

    return rows.map((row) => {
      const episode: EpisodeLink = { title: row.title, link: row.link };
      if (row.description) episode.description = row.description;
      return episode;
    });
  } catch (_error) {
    return [];
  }
};
