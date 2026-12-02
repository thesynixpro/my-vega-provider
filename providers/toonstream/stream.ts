import { ProviderContext, Stream } from "../types";
import { getDirectMediaStream } from "../directMedia";

/**
 * ToonStream remains a catalogue-site launcher. Native playback is offered only
 * when Vega is given a direct MP4/HLS URL; the provider does not scrape the
 * website or resolve third-party file hosts.
 */
export const getStream = async function ({ link }: {
  link: string;
  type?: string;
  signal?: AbortSignal;
  providerContext?: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  return getDirectMediaStream("ToonStream", link);
};
