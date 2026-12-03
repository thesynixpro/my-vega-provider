import { ProviderContext, SettingsField } from "../types";

const DEFAULT_BASE = "https://www.hindianime.site";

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
      description: "The site moves between domains; paste the current official host if the default is blocked. Only hindianime hosts are accepted.",
      placeholder: DEFAULT_BASE,
      defaultValue: "",
    },
    {
      key: "requestTimeoutSecs",
      type: "number",
      label: "Request Timeout (seconds)",
      description: "Maximum time to wait for a JSON response",
      defaultValue: 20,
      min: 5,
      max: 60,
    },
  ];
};
