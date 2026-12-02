import type { ProviderContext, EpisodeLink } from "../types";
import {
  cleanText,
  safeHttpUrl,
  readWebSession,
  saveWebSession,
  requestHeaders,
  openUserPage,
  isAccessGate,
  slugToTitle,
} from "../sitePlayback";

const BASE_URL = "https://toonstream.us/";
const SESSION_KEY = "toonstream.webSession";

function isSiteUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "toonstream.us" || host.endsWith(".toonstream.us");
  } catch (_error) { return false; }
}

function episodeCoordinates(value: string): { season: number; episode: number } | null {
  const text = cleanText(value);
  const patterns = [
    /\bS\s*0*(\d{1,2})\s*\|?\s*E\s*0*(\d{1,3})\b/i,
    /\bS\s*0*(\d{1,2})\s*E\s*0*(\d{1,3})\b/i,
    /\b(\d{1,2})\s*[xX×]\s*(\d{1,3})\b/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return { season: Number(match[1]), episode: Number(match[2]) };
  }
  const ep = text.match(/\b(?:episode|ep)\s*0*(\d{1,3})\b/i);
  if (ep) return { season: 1, episode: Number(ep[1]) };
  return null;
}

function coordinatesFromSlug(link: string): { season: number; episode: number } | null {
  try {
    const slug = new URL(link).pathname.split("/").filter(Boolean).pop() || "";
    return episodeCoordinates(slug.replace(/[-_]/g, " "));
  } catch (_error) { return null; }
}

function findEpisodeCoordinates(anchor: any, link: string): { season: number; episode: number } | null {
  let current = anchor;
  for (let depth = 0; depth < 9; depth += 1) {
    if (!current || !current.length) break;
    const text = cleanText(current.text());
    if (text.length > 0 && text.length < 700) {
      const found = episodeCoordinates(text);
      if (found) return found;
    }
    current = current.parent();
  }
  return coordinatesFromSlug(link);
}

export function parseEpisodesFromHtml(html: string, context: ProviderContext, pageUrl: string): EpisodeLink[] {
  const $ = context.cheerio.load(html);
  const result: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};

  // Actual ToonStream series markup links the word "View" to /episode/<slug>.
  // Do not filter by anchor text; identify the route first.
  $("a[href*='/episode/'], a[href*='/episodes/']").each((_index: number, element: any) => {
    const anchor = $(element);
    const link = safeHttpUrl(anchor.attr("href"), pageUrl);
    if (!link || !isSiteUrl(link) || link === pageUrl || seen[link]) return;

    let pathname = "";
    try { pathname = new URL(link).pathname.toLowerCase(); } catch (_error) { return; }
    if (!/^\/episodes?\//.test(pathname)) return;

    const coords = findEpisodeCoordinates(anchor, link);
    const slugTitle = slugToTitle(pathname.split("/").filter(Boolean).pop() || "");
    const title = coords
      ? `Season ${coords.season} · Episode ${coords.episode}`
      : (/^view$|^watch$|^play$/i.test(cleanText(anchor.text())) ? slugTitle : cleanText(anchor.attr("title") || anchor.text()) || slugTitle);
    if (!title) return;

    seen[link] = true;
    result.push({ title, link });
  });

  result.sort((a, b) => {
    const ca = episodeCoordinates(a.title);
    const cb = episodeCoordinates(b.title);
    if (ca && cb) return ca.season - cb.season || ca.episode - cb.episode;
    return a.title.localeCompare(b.title);
  });
  return result.slice(0, 300);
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
  if (!providerContext || !safePage || !isSiteUrl(safePage)) return [];

  const session = await readWebSession(providerContext, SESSION_KEY);
  let html = "";
  try { html = await fetchHtml(safePage, providerContext, session); } catch (_error) { html = ""; }

  let episodes = html ? parseEpisodesFromHtml(html, providerContext, safePage) : [];
  if (episodes.length) return episodes;

  const gated = !html || isAccessGate(html, safePage);
  const web = await openUserPage(
    providerContext,
    safePage,
    "ToonStream episodes",
    gated
      ? "ToonStream requires its own access step. Complete the site's displayed access option yourself, return to the series page if needed, and wait for its episodes to appear. Vega will not bypass the shortener or ads."
      : "Wait for the series page and its episode list to load. Vega reads the visible /episode/ links only.",
  );
  if (web) {
    await saveWebSession(providerContext, SESSION_KEY, web);
    if (web.data) episodes = parseEpisodesFromHtml(web.data, providerContext, web.url || safePage);
  }
  if (episodes.length) return episodes;

  // Keep a visible action rather than showing a blank episode section.
  return [{
    title: "Open ToonStream episode list",
    link: safePage,
    description: "No public episode links were returned. Open the source page and complete its own access flow if displayed.",
  }];
};
