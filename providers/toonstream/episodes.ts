import type { ProviderContext, EpisodeLink } from "../types";
import { cleanText, safeHttpUrl } from "../sitePlayback";

const BASE_URL = "https://toonstream.us/";

function isSiteUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "toonstream.us" || host.endsWith(".toonstream.us");
  } catch (_error) {
    return false;
  }
}

/** Turn "S 1 | E 1" or "1x1" into "Season 1 - Episode 1". */
export function episodeLabel(raw: string): string {
  const text = cleanText(raw);
  const se = text.match(/\bS\s*0*(\d{1,2})\s*\|?\s*E\s*0*(\d{1,3})\b/i);
  if (se) return `Season ${Number(se[1])} \u00b7 Episode ${Number(se[2])}`;
  const x = text.match(/\b(\d{1,2})\s*[xX\u00d7]\s*(\d{1,3})\b/);
  if (x) return `Season ${Number(x[1])} \u00b7 Episode ${Number(x[2])}`;
  const ep = text.match(/\b(?:episode|ep)\s*0*(\d{1,3})\b/i);
  if (ep) return `Season 1 \u00b7 Episode ${Number(ep[1])}`;
  return text;
}

function coordinates(value: string): { season: number; episode: number } | null {
  const text = cleanText(value);
  const se = text.match(/\bS\s*0*(\d{1,2})\s*\|?\s*E\s*0*(\d{1,3})\b/i) || text.match(/\b(\d{1,2})\s*[xX\u00d7]\s*(\d{1,3})\b/);
  if (se) return { season: Number(se[1]), episode: Number(se[2]) };
  const ep = text.match(/\b(?:episode|ep)\s*0*(\d{1,3})\b/i);
  return ep ? { season: 1, episode: Number(ep[1]) } : null;
}

/** Parse the real series markup: ul#episode_by_temp > li > article.episodes. */
export function parseEpisodesFromHtml(html: string, context: ProviderContext, pageUrl: string): EpisodeLink[] {
  const $ = context.cheerio.load(html);
  const result: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};

  const push = (title: string, link: string) => {
    if (!link || !isSiteUrl(link) || link === pageUrl || seen[link]) return;
    let pathname = "";
    try {
      pathname = new URL(link).pathname.toLowerCase();
    } catch (_error) {
      return;
    }
    if (!/^\/episodes?\//.test(pathname)) return;
    seen[link] = true;
    result.push({ title: episodeLabel(title) || "Episode", link });
  };

  $('#episode_by_temp article, ul#episode_by_temp li, article.post.episodes, article.episodes').each((_index: number, element: any) => {
    const card = $(element);
    const anchor = card.find("a.lnk-blk[href], a[href*='/episode/'], a[href]").first();
    if (!anchor.length) return;
    const link = safeHttpUrl(anchor.attr("href"), pageUrl);
    if (!link) return;
    const label = cleanText(
      card.find("h5.entry-title1, .entry-title1, h5.entry-title, .entry-title").first().text() ||
        card.find("span.num-epi, .num-epi").first().text(),
    );
    push(label || link, link);
  });

  if (!result.length) {
    $("a[href*='/episode/']").each((_index: number, element: any) => {
      const anchor = $(element);
      push(cleanText(anchor.attr("title") || anchor.text()), safeHttpUrl(anchor.attr("href"), pageUrl));
    });
  }

  result.sort((a, b) => {
    const ca = coordinates(a.title);
    const cb = coordinates(b.title);
    if (ca && cb) return ca.season - cb.season || ca.episode - cb.episode;
    return a.title.localeCompare(b.title);
  });
  return result.slice(0, 300);
}

async function fetchHtml(url: string, context: ProviderContext, session?: { cookies?: string; userAgent?: string }): Promise<string> {
  const response = await context.axios.get(url, {
    headers: {
      ...(context.commonHeaders || {}),
      Referer: BASE_URL,
      ...(session && session.cookies ? { Cookie: session.cookies } : {}),
      ...(session && session.userAgent ? { "User-Agent": session.userAgent } : {}),
    },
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

  const episodes = html ? parseEpisodesFromHtml(html, providerContext, safePage) : [];
  if (episodes.length) return episodes;

  return [
    {
      title: "Open ToonStream episode list",
      link: safePage,
      description: "No public episode links were returned in the series page. Open the source page to view its episode list.",
    },
  ];
};
