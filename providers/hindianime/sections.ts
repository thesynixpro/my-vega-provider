// Shape of the site's public catalogue (https://<host>/api/catalog.json).
//
// The endpoint publishes two top-level arrays: `movies` and `series`. Both item
// shapes carry the same identity fields, so the catalogue, listing and metadata
// modules share this one description instead of re-declaring it.
export interface CatalogItem {
  id?: string;
  title?: string;
  link?: string;
  poster?: string;
  backdrop?: string;
  banner?: string;
  year?: string | number;
  rating?: unknown;
  type?: string;
  genres?: string[];
  overview?: string;
  seasonsCount?: number;
  totalEpisodes?: number;
}

export interface CatalogData {
  movies?: CatalogItem[];
  series?: CatalogItem[];
}

/**
 * Every title the catalogue publishes, movies and series alike, de-duplicated
 * by link (falling back to id or title).
 */
export function allItems(data: any): CatalogItem[] {
  const out: CatalogItem[] = [];
  const seen: Record<string, boolean> = {};
  const push = (item: CatalogItem) => {
    if (!item || typeof item !== "object") return;
    const id = String(item.link || item.id || item.title || "");
    if (!id || seen[id]) return;
    seen[id] = true;
    out.push(item);
  };
  const source = (data || {}) as CatalogData;
  if (Array.isArray(source.movies)) source.movies.forEach(push);
  if (Array.isArray(source.series)) source.series.forEach(push);
  return out;
}

/** True for a series entry; false for a movie entry. */
export function isSeries(item: CatalogItem): boolean {
  return String(item && item.type ? item.type : "").toUpperCase() === "SERIES";
}
