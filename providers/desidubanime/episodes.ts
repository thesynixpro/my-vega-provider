import type { EpisodeLink, ProviderContext } from "../types";
import { absoluteUrl, cleanText, fetchJson, fetchPage, readSettings } from "./common";

const MAX_PAGES = 20;

function seasonIdFromUrl(value: string): string {
  const match = String(value || "").match(/[?&]season=(\d+)/i);
  return match ? match[1] : "";
}

function episodeTitle(episode: any): string {
  const number = cleanText(episode && episode.number) || "Episode";
  const title = cleanText(episode && episode.title);
  if (!title) return number;
  const combined = number + " - " + title;
  return combined.length > 140 ? combined.slice(0, 137) + "..." : combined;
}

/** Fallback for pages on which the theme printed the active season's episodes. */
function embeddedEpisodes(
  html: string,
  providerContext: ProviderContext,
  pageUrl: string,
): EpisodeLink[] {
  const $ = providerContext.cheerio.load(html);
  const episodes: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};
  const scope = $("#episodeGrid").length ? $("#episodeGrid") : $.root();

  scope.find("a[href*='/watch/']").each((_index: number, element: any) => {
    const node = $(element);
    const link = absoluteUrl(node.attr("href"), pageUrl);
    if (!link || seen[link]) return;
    const number = cleanText(node.attr("title")) || cleanText(node.text());
    if (!number) return;
    seen[link] = true;
    episodes.push({
      title: number,
      link: link,
      description: cleanText(node.find("[data-title]").text()),
      image: absoluteUrl(node.find("img").first().attr("src"), pageUrl),
    });
  });

  return episodes;
}

export const getEpisodes = async function ({
  url,
  providerContext,
}: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  if (!providerContext || !url) return [];
  const settings = await readSettings(providerContext);
  let seasonId = seasonIdFromUrl(url);
  let pageUrl = absoluteUrl(url, settings.baseUrl);

  if (!seasonId && pageUrl) {
    try {
      const page = await fetchPage(pageUrl, providerContext, settings);
      pageUrl = page.url || pageUrl;
      const $ = providerContext.cheerio.load(page.html);
      seasonId = cleanText($("#seasonContent").attr("data-season"));
      if (!seasonId) {
        const buttons = $("#seasonButtonsContainer button[data-season]");
        if (buttons.length) seasonId = cleanText(buttons.first().attr("data-season"));
      }
      if (!seasonId) {
        const embedded = embeddedEpisodes(page.html, providerContext, pageUrl);
        if (embedded.length) return embedded;
      }
    } catch (_error) {
      // Fall through to the AJAX listing.
    }
  }

  if (!seasonId) return [];

  const episodes: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const endpoint =
      settings.baseUrl +
      "/wp-admin/admin-ajax.php?action=get_episodes&anime_id=" +
      encodeURIComponent(seasonId) +
      "&page=" +
      page +
      "&order=asc";
    const payload = await fetchJson(endpoint, providerContext, settings, settings.baseUrl + "/");
    const data = payload && payload.data ? payload.data : null;
    if (!data || !Array.isArray(data.episodes) || !data.episodes.length) break;

    data.episodes.forEach((episode: any) => {
      const link = absoluteUrl(episode && episode.url, settings.baseUrl);
      if (!link || seen[link]) return;
      seen[link] = true;
      episodes.push({
        title: episodeTitle(episode),
        link: link,
        description: cleanText(episode.description),
        image: absoluteUrl(episode.thumbnail, settings.baseUrl),
      });
    });

    const maxPages = Number(data.max_episodes_page || 1);
    if (!isFinite(maxPages) || page >= maxPages) break;
  }

  episodes.sort((left, right) => {
    const leftNumber = Number((left.title.match(/Episode\s+(\d+)/i) || [])[1] || 0);
    const rightNumber = Number((right.title.match(/Episode\s+(\d+)/i) || [])[1] || 0);
    return leftNumber - rightNumber;
  });

  return episodes;
};
