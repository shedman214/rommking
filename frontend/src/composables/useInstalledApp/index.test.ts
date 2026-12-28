import { afterEach, describe, expect, it, vi } from "vitest";

describe("useInstalledApp", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("is false in a normal browser tab", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { useInstalledApp } = await import(".");
    expect(useInstalledApp().installedApp.value).toBe(false);
  });

  it("is true in an installed app window", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("standalone"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { useInstalledApp } = await import(".");
    expect(useInstalledApp().installedApp.value).toBe(true);
  });
});
