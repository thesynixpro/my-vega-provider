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
      description: "Which resolution is listed first when a clip publishes several",
      options: [
        { label: "Auto (best available)", value: "auto" },
        { label: "2160p", value: "2160" },
        { label: "1440p", value: "1440" },
        { label: "1080p", value: "1080" },
        { label: "720p", value: "720" },
        { label: "480p", value: "480" },
        { label: "360p", value: "360" },
        { label: "240p", value: "240" },
      ],
      defaultValue: "auto",
    },
    {
      key: "allowedResolutions",
      type: "multiselect",
      label: "Allowed Resolutions",
      description: "Hide resolved files whose URL declares another resolution",
      options: [
        { label: "2160p", value: "2160" },
        { label: "1440p", value: "1440" },
        { label: "1080p", value: "1080" },
        { label: "720p", value: "720" },
        { label: "480p", value: "480" },
        { label: "360p", value: "360" },
        { label: "240p", value: "240" },
      ],
      defaultValue: ["2160", "1440", "1080", "720", "480", "360", "240"],
    },
    {
      key: "baseUrlOverride",
      type: "text",
      label: "Custom Domain / Mirror URL",
      description: "Paste the current official host if metaporn.com moves or is blocked",
      placeholder: DEFAULT_BASE_URL,
      defaultValue: "",
    },
    {
      key: "requestTimeoutSecs",
      type: "number",
      label: "Request Timeout (seconds)",
      description: "Maximum time to wait for a page or player response",
      defaultValue: 25,
      min: 5,
      max: 90,
    },
  ];
};