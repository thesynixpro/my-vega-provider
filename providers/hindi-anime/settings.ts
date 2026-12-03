import { ProviderContext, SettingsField } from "../types";

const DEFAULT_BASE = "https://hindi-anime.com";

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
      label: "Custom Host / Mirror URL",
      description: "The site can move domains; paste the current official host if the default is blocked. Only hindi-anime.com hosts are accepted.",
      placeholder: DEFAULT_BASE,
      defaultValue: "",
    },
    {
      key: "requestTimeoutSecs",
      type: "number",
      label: "Request Timeout (seconds)",
      description: "Maximum time to wait for a response",
      defaultValue: 20,
      min: 5,
      max: 60,
    },
  ];
};
