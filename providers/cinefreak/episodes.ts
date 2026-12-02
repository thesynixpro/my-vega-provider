import type { ProviderContext, EpisodeLink } from "../types";
import { cleanText, safeHttpUrl } from "../sitePlayback";

const BASE_URL = "https://cinefreak.net/";
const DOMAIN = "cinefreak.net";

/** The download table on a movie/series page links only to CineFreak itself. */
export const DOWNLOAD_LIST_SELECTOR = ".movie-download-list a[href], .download-list a[href], .downloads a[href], a.download-link";

function isSiteUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === DOMAIN || host.endsWith("." + DOMAIN);
  } catch (_error) {
    return false;
  }
}

export interface SeriesEpisode {
  title: string;
  searchTitle: string;
  seasons: number;
  episode: number;
}

/**
 * CineFreak publishes a series' episode names as an inline `dataset` JSON blob.
 * It deliberately contains no file codes: the server looks them up itself and
 * gates playback behind Cloudflare Turnstile, which this adapter never bypasses.
 * We can therefore expose the real episode titles, but never an invented URL.
 */
export function parseSeriesDataset(html: string): SeriesEpisode[] {
  const match = String(html || "").match(/const\s+dataset\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (!match) return [];
  let dataset: any;
  try {
    dataset = JSON.parse(match[1]);
  } catch (_error) {
    return [];
  }
  if (!dataset || dataset.type !== "series" || !Array.isArray(dataset.seasons)) return [];

  const episodes: SeriesEpisode[] = [];
  dataset.seasons.forEach((season: any, seasonIndex: number) => {
    const name = cleanText(season.season_name || "Season " + (seasonIndex + 1));
    const title = cleanText(season.season_title || "");
    (Array.isArray(season.episodes) ? season.episodes : []).forEach((episode: any, episodeIndex: number) => {
      const episodeTitle = cleanText(episode.ep_title || episode.ep_num || "Episode " + (episodeIndex + 1));
      const meta = cleanText(episode.ep_meta || "");
      episodes.push({
        title: `${name} \u00b7 ${episodeTitle}`,
        searchTitle: title + " " + episodeTitle + (meta ? " " + meta : ""),
        seasons: seasonIndex + 1,
        episode: episodeIndex + 1,
      });
    });
  });
  return episodes;
}

/** Public, non-gated download rows on a CineFreak page. */
export function parseDownloadRows($: any, selector: string): { title: string; link: string }[] {
  const rows: { title: string; link: string }[] = [];
  const seen: Record<string, boolean> = {};
  $(selector).each((_index: number, element: any) => {
    const anchor = $(element);
    const link = safeHttpUrl(anchor.attr("href"), BASE_URL);
    if (!link || !isSiteUrl(link) || seen[link]) return;
    const title = cleanText(anchor.attr("title") || anchor.text()) || "Download";
    if (/\b(?:watch|play|stream)\b/i.test(title)) return;
    seen[link] = true;
    rows.push({ title, link });
  });
  return rows.slice(0, 40);
}

async function fetchHtml(url: string, context: ProviderContext): Promise<string> {
  const response = await context.axios.get(url, {
    headers: { ...(context.commonHeaders || {}), Accept: "text/html,*/*;q=0.8", Referer: BASE_URL },
    timeout: 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

export const getEpisodes = async function ({
  url,
  providerContext,
}: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  const safePage = safeHttpUrl(url, BASE_URL);
  if (!providerContext || !safePage || !isSiteUrl(safePage)) return [];

  let html = "";
  try {
    html = await fetchHtml(safePage, providerContext);
  } catch (_error) {
    html = "";
  }
  if (!html) return [];

  const dataset = parseSeriesDataset(html);
  if (dataset.length) {
    return dataset.slice(0, 500).map((episode) => {
      const target = new URL("search", safePage);
      target.searchParams.set("q", episode.searchTitle);
      return { title: episode.title, link: target.toString() };
    });
  }

  const $ = providerContext.cheerio.load(html);
  const downloads = parseDownloadRows($, DOWNLOAD_LIST_SELECTOR);
  if (downloads.length) return downloads.map((row) => ({ title: row.title, link: row.link }));

  return [
    {
      title: "Open CineFreak episode list",
      link: safePage,
      description:
        "CineFreak gated this series behind Cloudflare Turnstile (one challenge per visitor) plus a server-issued ticket. Vega does not bypass that gate; open the source page to view the episode list yourself.",
    },
  ];
};
