import type { ProviderContext, EpisodeLink } from "../types";
import {
  cleanText,
  safeHttpUrl,
  readWebSession,
  saveWebSession,
  requestHeaders,
  openUserPage,
} from "../sitePlayback";

const BASE_URL = "https://cinefreak.net/";
const SESSION_KEY = "cinefreak.webSession";
const ALLOWED_LINK_HOSTS = ["cinefreak.net", "cinecloud.top"];

function isAllowedHost(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return ALLOWED_LINK_HOSTS.some((allowed) => host === allowed || host.endsWith("." + allowed));
  } catch (_error) { return false; }
}

function episodeNumber(value: string): number | null {
  const match = cleanText(value).match(/\b(?:episode|ep)\s*0*(\d{1,3})\b/i);
  return match ? Number(match[1]) : null;
}

function seasonNumber(value: string): number | null {
  const match = cleanText(value).match(/\bseason\s*0*(\d{1,2})\b/i);
  return match ? Number(match[1]) : null;
}

function findEpisodeContext(anchor: any): string {
  let current = anchor;
  for (let depth = 0; depth < 11; depth += 1) {
    if (!current || !current.length) break;
    const text = cleanText(current.text());
    if (text && text.length <= 1400) {
      const matches = text.match(/\b(?:episode|ep)\s*0*\d{1,3}\b/gi) || [];
      const unique = Array.from(new Set(matches.map((value: string) => episodeNumber(value)).filter((n: number | null) => n !== null)));
      if (unique.length === 1) return text;
    }
    current = current.parent();
  }
  return "";
}

function findPreviousEpisodeContext(html: string, link: string): string {
  const position = html.indexOf(link);
  if (position < 0) return "";
  // Some themes render the EP label as a sibling before the external Watch
  // anchor, so it is not present in that anchor's parent text. Use the nearest
  // preceding public label as a fallback for the same episode row.
  const prefix = html.slice(Math.max(0, position - 2400), position);
  const episodePattern = /\b(?:episode|ep)\s*0*(\d{1,3})\b/gi;
  let episodeMatch: RegExpExecArray | null;
  let lastEpisode: RegExpExecArray | null = null;
  while ((episodeMatch = episodePattern.exec(prefix)) !== null) lastEpisode = episodeMatch;
  if (!lastEpisode) return "";
  const seasonPattern = /\bseason\s*0*(\d{1,2})\b/gi;
  let seasonMatch: RegExpExecArray | null;
  let lastSeason: RegExpExecArray | null = null;
  while ((seasonMatch = seasonPattern.exec(prefix)) !== null) lastSeason = seasonMatch;
  return `${lastSeason ? `Season ${lastSeason[1]} ` : ""}Episode ${lastEpisode[1]}`;
}

function slugEpisodeNumber(value: string): number | null {
  try {
    const slug = new URL(value).pathname.split("/").filter(Boolean).pop() || "";
    const match = slug.match(/(?:episode|ep)[-_ ]?0*(\d{1,3})/i) || slug.match(/(?:^|[-_])s?\d{1,2}[-_ ]?e(p)?[-_ ]?0*(\d{1,3})/i);
    if (!match) return null;
    return Number(match[1] || match[3]);
  } catch (_error) { return null; }
}

/** Parse CineFreak's episode rows and their generic Watch / quality links. */
export function parseEpisodesFromHtml(html: string, context: ProviderContext, pageUrl: string): EpisodeLink[] {
  const $ = context.cheerio.load(html);
  const groups: Record<string, { title: string; watch: string; fallback: string; description: string; season: number; episode: number }> = {};

  $("a[href]").each((_index: number, element: any) => {
    const anchor = $(element);
    const link = safeHttpUrl(anchor.attr("href"), pageUrl);
    if (!link || !isAllowedHost(link)) return;

    const host = new URL(link).hostname.toLowerCase();
    const pathname = new URL(link).pathname.toLowerCase();
    const anchorText = cleanText(anchor.attr("title") || anchor.text());
    const contextText = findEpisodeContext(anchor) || findPreviousEpisodeContext(html, link) || anchorText;
    const ep = episodeNumber(contextText) ?? slugEpisodeNumber(link);
    if (ep === null) return;

    const season = seasonNumber(contextText) ?? 0;
    const key = `${season}-${ep}`;
    const isCineCloud = host === "cinecloud.top" || host.endsWith(".cinecloud.top");
    const isCineFreak = host === "cinefreak.net" || host.endsWith(".cinefreak.net");
    const isWatch = /^(watch|play|stream|watch now)$/i.test(anchorText) || /\bwatch\b/i.test(anchorText);
    const isQuality = /\b(360|480|720|1080|1440|2160)p\b/i.test(anchorText) && !/subtitle|esub|srt/i.test(anchorText);

    // Episode rows link to CineCloud. Do not treat unrelated article/footer links
    // as playable, and do not attempt to follow third-party shorteners.
    if (isCineCloud && !isWatch && !isQuality) return;
    if (isCineFreak && !/^\/episode(?:s)?\//i.test(pathname) && !/\b(watch|play)\b/i.test(anchorText)) return;

    if (!groups[key]) {
      groups[key] = {
        title: `${season ? `Season ${season} · ` : ""}Episode ${ep}`,
        watch: "",
        fallback: "",
        description: cleanText(contextText).slice(0, 240),
        season,
        episode: ep,
      };
    }
    if (isWatch && !groups[key].watch) groups[key].watch = link;
    if ((isQuality || isCineFreak) && !groups[key].fallback) groups[key].fallback = link;
  });

  return Object.keys(groups)
    .sort((a, b) => groups[a].season - groups[b].season || groups[a].episode - groups[b].episode)
    .map((key) => {
      const entry = groups[key];
      return { title: entry.title, link: entry.watch || entry.fallback, description: entry.description };
    })
    .filter((item) => !!item.link)
    .slice(0, 300);
}

async function fetchHtml(url: string, context: ProviderContext, session: { cookies?: string; userAgent?: string }): Promise<string> {
  const response = await context.axios.get(url, {
    headers: requestHeaders(context, BASE_URL, session),
    timeout: 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

export const getEpisodes = async function ({ url, providerContext }: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  const safePage = safeHttpUrl(url, BASE_URL);
  if (!providerContext || !safePage || !/^cinefreak\.net$/i.test(new URL(safePage).hostname)) return [];

  const session = await readWebSession(providerContext, SESSION_KEY);
  let html = "";
  try { html = await fetchHtml(safePage, providerContext, session); } catch (_error) { html = ""; }

  let episodes = html ? parseEpisodesFromHtml(html, providerContext, safePage) : [];
  if (episodes.length) return episodes;

  // The on-page Prepare Stream control and some episode panels are JavaScript
  // rendered. Open the official page for the user, without auto-clicking it.
  const web = await openUserPage(
    providerContext,
    safePage,
    "CineFreak episodes",
    "Wait for the episode list. If the source page offers its own Prepare Stream button, you may tap it yourself. Vega only reads visible episode links and does not bypass ads or shorteners.",
  );
  if (web) {
    await saveWebSession(providerContext, SESSION_KEY, web);
    if (web.data) episodes = parseEpisodesFromHtml(web.data, providerContext, web.url || safePage);
  }
  if (episodes.length) return episodes;

  return [{
    title: "Open CineFreak episode list",
    link: safePage,
    description: "Individual episode links were not exposed in the returned page. Open the source page to view its current episode list.",
  }];
};
