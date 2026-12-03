import type { ProviderContext, EpisodeLink } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const DEFAULT_BASE = "https://hindidubanime.com";
const HOST = "hindidubanime.com";

/**
 * The kiranime theme names every episode route `/watch/<slug>-episode-<n>/`.
 * Read the number from that suffix first; it is the only numbering the site
 * itself guarantees.
 */
function episodeNumber(value: string): number {
  const href = String(value || "");
  const fromHref = href.match(/episode[-\s]*(\d+)/i);
  if (fromHref) return Number(fromHref[1]);
  const fromText = clean(href).match(/(\d+)/);
  return fromText ? Number(fromText[1]) : 0;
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

    const add = (href: string, titleText: string) => {
      const resolved = absUrl(href, pageUrl);
      if (!resolved || !isHost(resolved, HOST) || seen[resolved]) return;
      if (!/\/watch\/[^/?#]+/i.test(resolved)) return;
      const num = episodeNumber(resolved);
      const raw = clean(titleText);
      // The anchor's title/text is the long form ("Overgeared ... Episode 10")
      // while the slide visibly shows "Episode 10"; keep the short label.
      const labelled = raw.match(/episode\s*(\d+)/i);
      const title = labelled ? "Episode " + labelled[1] : raw || (num ? "Episode " + num : "Episode");
      seen[resolved] = true;
      episodes.push({ title: title, link: resolved });
    };

    // Current markup: the episode swiper renders one <a>/slide per episode,
    // newest first, each carrying the episode title in its `title` attribute.
    $(".swiper-episode-anime .swiper-slide > a[href], .swiper-episode-anime a[href]").each(
      (_index: number, element: any) => {
        const node = $(element);
        add(node.attr("href") || "", node.attr("title") || node.find("[class*='episode'], [class*='title']").first().text() || node.text());
      },
    );

    // Older/mirror markup: the theme can still render a plain episode list, or
    // just the "Episodes" heading followed by the same /watch/ anchors.
    if (!episodes.length) {
      $("a[href]").each((_index: number, element: any) => {
        const node = $(element);
        const href = String(node.attr("href") || "");
        if (!/\/watch\/[^/?#]*episode[-\s]*\d+/i.test(href)) return;
        add(href, node.attr("title") || node.text());
      });
    }

    if (!episodes.length) {
      const heading = $("h1, h2, h3").filter((_index: number, element: any) =>
        /episode/i.test(clean($(element).text())),
      );
      heading
        .nextAll()
        .find("a[href]")
        .each((_index: number, element: any) => {
          add($(element).attr("href") || "", $(element).attr("title") || $(element).text());
        });
    }

    episodes.sort((a, b) => episodeNumber(a.link) - episodeNumber(b.link));
    return episodes;
  } catch (_error) {
    return [];
  }
};
