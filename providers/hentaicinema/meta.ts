import type { ProviderContext, Info } from "../types";

const BASE = "https://hentaicinema.com";

export async function getMeta({ link }: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const webUrl = /^https?:\/\//i.test(String(link || "")) ? String(link) : BASE;
  return {
    title: "HentaiCinema",
    image: "",
    synopsis: "Disabled by default: this is an adult site and is out of scope for this anime-focused collection. The adapter is preserved but disabled.",
    imdbId: "",
    type: "series",
    tags: ["Disabled"],
    cast: [],
    linkList: [],
    webUrl: webUrl,
  };
}
