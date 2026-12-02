import { ProviderContext, Post } from "../types";
import { readChannelFeed } from "../youtubeOfficial";
import { config } from "./config";
export const getPosts = async function({ signal, providerContext }: { filter: string; page: number; providerValue: string; signal: AbortSignal; providerContext: ProviderContext }): Promise<Post[]> {
  const posts = await readChannelFeed(config, providerContext, signal);
  return posts.filter((post) => !/\b(shorts?|teaser|trailer|preview|opening|ending|pv)\b/i.test(post.title));
};
export const getSearchPosts = async function({ searchQuery, signal, providerContext }: { searchQuery: string; page: number; providerValue: string; signal: AbortSignal; providerContext: ProviderContext }): Promise<Post[]> {
  const query = String(searchQuery || "").trim().toLowerCase();
  if (!query) return [];
  const posts = await readChannelFeed(config, providerContext, signal);
  return posts.filter((post) => post.title.toLowerCase().includes(query));
};
