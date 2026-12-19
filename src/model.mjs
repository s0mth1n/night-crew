import { ChatCompletionsCompatibleProvider, EchoModelProvider } from "@future-agi/omega-core";
import { cfg } from "./config.mjs";

export function createModel() {
  if (process.env.MODEL === "echo") return new EchoModelProvider();
  return new ChatCompletionsCompatibleProvider({
    id: "crew",
    model: cfg.modelId,
    baseUrl: cfg.modelBaseUrl,
    apiKey: cfg.modelApiKey,
  });
}
