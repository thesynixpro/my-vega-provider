import type { EpisodeLink, ProviderContext } from "../types";
import {
  DEFAULT_BASE_URL,
  animeIdFromHtml,
  cleanText,
  episodeUrl,
  fetchHtml,
  fetchJson,
  readSettings,
  seriesUrl,
} from "./common";

function episodeTitle(number: number, rawTitle: string): string {
  const label = cleanText(rawTitle);
  if (!label || /^full$/i.test(label) || /^episode\s*\d*$/i.test(label)) {
    return "Episode " + String(number);
  }
  return "Episode " + String(number) + " - " + label;
}

export const getEpisodes = async function ({
  url,
  providerContext,
  signal,
}: {
  url: string;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  const settings = await readSettings(providerContext);
  const pageUrl = seriesUrl(url, settings.baseUrl || DEFAULT_BASE_URL);
  if (!pageUrl) return [];

  const html = await fetchHtml(pageUrl, providerContext, settings.timeoutMs, signal);
  const animeId = animeIdFromHtml(html);
  if (!animeId) return [];

  const listUrl =
    (settings.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "") + "/ajax/episode/list/" + animeId;
  const payload = await fetchJson(listUrl, pageUrl, providerContext, settings.timeoutMs, signal);
  const fragment = payload && typeof payload.html === "string" ? payload.html : "";
  if (!fragment) return [];

  const $ = providerContext.cheerio.load(fragment);
  const episodes: { number: number; title: string; link: string }[] = [];
  const seen: Record<number, boolean> = {};

  $(".ep-item").each((_index: number, element: any) => {
    const node = $(element);
    const number = Math.floor(Number(node.attr("data-number") || ""));
    if (!isFinite(number) || number <= 0 || seen[number]) return;
    seen[number] = true;
    episodes.push({
      number: number,
      title: cleanText(node.attr("title") || ""),
      link: episodeUrl(pageUrl, number),
    });
  });

  episodes.sort((left, right) => left.number - right.number);
  return episodes.map((episode) => ({
    title: episodeTitle(episode.number, episode.title),
    link: episode.link,
    description: "SUB / DUB",
  }));
};