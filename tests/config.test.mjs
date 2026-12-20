import test from "node:test";
import assert from "node:assert/strict";

test("default configuration values when no environment variables are present", async () => {
  // Clear relevant env vars before importing config
  const envKeys = [
    "GITHUB_REPOSITORY",
    "SONAR_HOST_URL",
    "TIRION_PROVIDER_PROFILE",
    "TIRION_MODEL",
    "CHECK_COMMAND",
    "MAX_ISSUES",
    "MODEL_BASE_URL",
  ];
  const saved = {};
  for (const k of envKeys) {
    saved[k] = process.env[k];
    delete process.env[k];
  }

  try {
    const { cfg, fixtureMode } = await import(`../src/config.mjs?defaults=${Date.now()}`);
    assert.equal(cfg.repo, "s0mth1n/night-crew");
    assert.equal(cfg.sonarHost, "https://sonarcloud.io");
    assert.equal(cfg.tirionProvider, "google");
    assert.equal(cfg.tirionModel, "gemini-3.5-flash-lite");
    assert.equal(cfg.checkCommand, "npm test");
    assert.equal(cfg.maxIssues, 3);
    assert.equal(cfg.modelBaseUrl, "http://127.0.0.1:8788/v1");
    assert.equal(fixtureMode, true);
  } finally {
    for (const k of envKeys) {
      if (saved[k] !== undefined) {
        process.env[k] = saved[k];
      } else {
        delete process.env[k];
      }
    }
  }
});

test("environment variables override configuration defaults", async () => {
  process.env.GITHUB_REPOSITORY = "owner/repo";
  process.env.SONAR_HOST_URL = "https://sonar.example.com";
  process.env.TIRION_PROVIDER_PROFILE = "anthropic";
  process.env.TIRION_MODEL = "claude-3";
  process.env.CHECK_COMMAND = "npm run custom";
  process.env.MAX_ISSUES = "5";
  process.env.MODEL_BASE_URL = "http://localhost:9999/v1";
  process.env.SONAR_TOKEN = "some-token";

  try {
    const { cfg, fixtureMode } = await import(`../src/config.mjs?override=${Date.now()}`);
    assert.equal(cfg.repo, "owner/repo");
    assert.equal(cfg.sonarHost, "https://sonar.example.com");
    assert.equal(cfg.tirionProvider, "anthropic");
    assert.equal(cfg.tirionModel, "claude-3");
    assert.equal(cfg.checkCommand, "npm run custom");
    assert.equal(cfg.maxIssues, 5);
    assert.equal(cfg.modelBaseUrl, "http://localhost:9999/v1");
    assert.equal(fixtureMode, false);
  } finally {
    delete process.env.GITHUB_REPOSITORY;
    delete process.env.SONAR_HOST_URL;
    delete process.env.TIRION_PROVIDER_PROFILE;
    delete process.env.TIRION_MODEL;
    delete process.env.CHECK_COMMAND;
    delete process.env.MAX_ISSUES;
    delete process.env.MODEL_BASE_URL;
    delete process.env.SONAR_TOKEN;
  }
});
