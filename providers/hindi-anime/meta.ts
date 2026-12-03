import type { ProviderContext, Info } from "../types";

const BASE = "https://hindi-anime.com";

export async function getMeta({ link }: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const webUrl = /^https?:\/\//i.test(String(link || "")) ? String(link) : BASE;
  return {
    title: "Hindi Anime",
    image: "",
    synopsis: "hindi-anime.com renders its catalogue and player entirely in the browser, so this disabled adapter exposes only the source page.",
    imdbId: "",
    type: "series",
    tags: ["Disabled"],
    cast: [],
    linkList: [],
    webUrl: webUrl,
  };
}
