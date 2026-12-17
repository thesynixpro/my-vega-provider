import { ProviderContext, SettingsField } from "../types";
import { DEFAULT_BASE_URL } from "./common";

export const getSettingsSchema = async function ({
  providerContext,
}: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  void providerContext;
  return [
    {
      key: "preferredQuality",
      type: "select",
      label: "Preferred Quality",
      description: "Which resolution is listed first when several streams resolve",
      options: [
        { label: "Auto (best available)", value: "auto" },
        { label: "1080p", value: "1080" },
        { label: "720p", value: "720" },
        { label: "480p", value: "480" },
        { label: "360p", value: "360" },
      ],
      defaultValue: "auto",
    },
    {
      key: "allowedResolutions",
      type: "multiselect",
      label: "Allowed Resolutions",
      description: "Hide resolved streams whose playlist reports another resolution",
      options: [
        { label: "2160p", value: "2160" },
        { label: "1080p", value: "1080" },
        { label: "720p", value: "720" },
        { label: "480p", value: "480" },
        { label: "360p", value: "360" },
      ],
      defaultValue: ["1080", "720", "480", "360"],
    },
    {
      key: "includeDub",
      type: "toggle",
      label: "Include DUB servers",
      description: "Show the English dub buttons next to the subtitled ones",
      defaultValue: true,
    },
    {
      key: "baseUrlOverride",
      type: "text",
      label: "Custom Domain / Mirror URL",
      description: "AnimeSalt rotates domains; paste the current official host if the default is blocked",
      placeholder: DEFAULT_BASE_URL,
      defaultValue: "",
    },
    {
      key: "requestTimeoutSecs",
      type: "number",
      label: "Request Timeout (seconds)",
      description: "Maximum time to wait for a page or player response",
      defaultValue: 20,
      min: 5,
      max: 60,
    },
  ];
};