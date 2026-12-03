import { ProviderContext, SettingsField } from "../types";

const DEFAULT_BASE = "https://animixstream.com";

export const getSettingsSchema = async function ({
  providerContext,
}: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  void providerContext;
  return [
    {
      key: "baseUrlOverride",
      type: "text",
      label: "Custom Domain / Mirror URL",
      description: "Paste the current official host if the default is blocked. Only animixstream hosts are accepted.",
      placeholder: DEFAULT_BASE,
      defaultValue: "",
    },
    {
      key: "requestTimeoutSecs",
      type: "number",
      label: "Request Timeout (seconds)",
      description: "Maximum time to wait for a page response",
      defaultValue: 20,
      min: 5,
      max: 60,
    },
  ];
};
