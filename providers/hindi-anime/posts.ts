import type { ProviderContext, Post } from "../types";

/**
 * hindi-anime.com is a client-rendered Next.js app: every server response is a
 * suspense shell (React streaming templates) with no card markup, so there is
 * no server-rendered catalogue a provider can read. This adapter is shipped
 * disabled and returns [] rather than synthesising results.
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
