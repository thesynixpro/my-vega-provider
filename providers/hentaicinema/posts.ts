import type { ProviderContext, Post } from "../types";

/**
 * Disabled: this is an adult site and is out of scope for this anime-focused
 * collection, matching how the existing adult/tube adapters are handled. The
 * adapter is preserved but disabled and returns no data; it never surfaces
 * adult titles, images or fixtures.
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
