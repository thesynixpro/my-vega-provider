import type { ProviderContext, Info } from "../types";

const BASE = "https://theogpiratebot.online";

export async function getMeta({ link }: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const webUrl = /^https?:\/\//i.test(String(link || "")) ? String(link) : BASE;
  return {
    title: "The OG Pirate Bot",
    image: "",
    synopsis: "Disabled: this is a client-only SPA whose API routes return the app shell rather than data. No catalogue or metadata can be read, so the adapter is shipped disabled instead of guessing an endpoint.",
    imdbId: "",
    type: "series",
    tags: ["Disabled"],
    cast: [],
    linkList: [],
    webUrl: webUrl,
  };
}
