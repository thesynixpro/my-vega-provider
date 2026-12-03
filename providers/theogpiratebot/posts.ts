import type { ProviderContext, Post } from "../types";

/**
 * theogpiratebot.online is a client-only React/Vite SPA. Its index.html is an
 * empty mount point and the documented /api/* routes return the SPA shell
 * rather than JSON, so no catalogue or metadata can be read. Shipped disabled
 * rather than guessing an endpoint.
 */
export async function getPosts(_params: {
  filter: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  return [];
}

export async function getSearchPosts(_params: {
  searchQuery: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  return [];
}
