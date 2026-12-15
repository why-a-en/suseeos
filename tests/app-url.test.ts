import { afterEach, describe, expect, it } from "vitest";
import { appBaseURL, isProductionDeployment } from "@/lib/app-url";

// Links in invitation and password-reset emails are built from appBaseURL().
// Each DigitalOcean app binds APP_BASE_URL and BETTER_AUTH_URL to its own
// ${APP_URL} (.do/*.yaml), so a staging email must link back to staging,
// never production.
const KEYS = ["APP_BASE_URL", "BETTER_AUTH_URL", "APP_ENV"] as const;

function withEnv(vars: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const key of KEYS) {
    if (key in vars) process.env[key] = vars[key];
    else delete process.env[key];
  }
}

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
});

describe("appBaseURL", () => {
  it("prefers APP_BASE_URL, without a trailing slash", () => {
    withEnv({
      APP_BASE_URL: "https://custom.example.com/",
      BETTER_AUTH_URL: "https://other.example.com",
    });
    expect(appBaseURL()).toBe("https://custom.example.com");
  });

  it("falls back to BETTER_AUTH_URL when APP_BASE_URL is unset or empty", () => {
    withEnv({ BETTER_AUTH_URL: "https://fallback.example.com" });
    expect(appBaseURL()).toBe("https://fallback.example.com");
    withEnv({ APP_BASE_URL: "", BETTER_AUTH_URL: "https://fallback.example.com" });
    expect(appBaseURL()).toBe("https://fallback.example.com");
  });

  it("falls back to localhost when neither is set", () => {
    withEnv({});
    expect(appBaseURL()).toBe("http://localhost:3000");
  });
});

describe("isProductionDeployment", () => {
  it("is true only for APP_ENV=production", () => {
    withEnv({ APP_ENV: "production" });
    expect(isProductionDeployment()).toBe(true);
    withEnv({ APP_ENV: "staging" });
    expect(isProductionDeployment()).toBe(false);
    withEnv({});
    expect(isProductionDeployment()).toBe(false);
  });
});
