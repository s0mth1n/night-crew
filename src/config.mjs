export const cfg = {
  repo: process.env.GITHUB_REPOSITORY ?? "s0mth1n/night-crew",
  sonarToken: process.env.SONAR_TOKEN ?? "",
  sonarProject: process.env.SONAR_PROJECT_KEY ?? "",
  sonarOrg: process.env.SONAR_ORG ?? "",
  sonarHost: process.env.SONAR_HOST_URL ?? "https://sonarcloud.io",
  githubToken: process.env.GITHUB_TOKEN ?? "",
  // Pushing a branch that changes a workflow file needs the workflows scope, which
  // the Actions token cannot have; a repo secret carries a token that can.
  pushToken: process.env.CREW_PUSH_TOKEN ?? process.env.GITHUB_TOKEN ?? "",
  tirionBin: process.env.TIRION_BIN ?? "tirion",
  tirionProvider: process.env.TIRION_PROVIDER_PROFILE ?? "google",
  tirionModel: process.env.TIRION_MODEL ?? "gemini-3.5-flash-lite",
  checkCommand: process.env.CHECK_COMMAND ?? "npm test",
  maxIssues: Number(process.env.MAX_ISSUES ?? 3),
  modelId: process.env.MODEL_ID ?? "gemini-3.5-flash-lite",
  modelBaseUrl: process.env.MODEL_BASE_URL ?? "http://127.0.0.1:8788/v1",
  modelApiKey: process.env.MODEL_API_KEY ?? "shim",
};

export const fixtureMode = !cfg.sonarToken;
