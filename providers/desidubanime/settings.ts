import type { ProviderContext, SettingsField } from "../types";
import { DEFAULT_BASE_URL } from "./common";

export const getSettingsSchema = async function ({
  providerContext,
}: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: "preferredAudio",
      type: "select",
      label: "Preferred Audio",
      description: "Order multi-audio servers (Dub or Sub) first when both are offered",
      options: [
        { label: "Dub first", value: "dub" },
        { label: "Sub first", value: "sub" },
        { label: "Any", value: "any" },
      ],
      defaultValue: "dub",
    },
    {
      key: "baseUrlOverride",
      type: "text",
      label: "Custom Domain / Mirror",
      description: "Only used when DesiDubAnime moves to another domain on the same host",
      placeholder: DEFAULT_BASE_URL,
      defaultValue: "",
    },
    {
      key: "requestTimeoutSecs",
      type: "number",
      label: "Request Timeout (seconds)",
      description: "How long a Cloudflare-protected page may take to load",
      defaultValue: 25,
      min: 5,
      max: 90,
    },
  ];
};
