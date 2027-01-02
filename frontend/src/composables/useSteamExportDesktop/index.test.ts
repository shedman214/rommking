import { describe, expect, it } from "vitest";
import { isMobileSteamExportDevice } from "./index";

describe("Steam shortcut export device", () => {
  it("excludes phones and tablets even in landscape", () => {
    expect(
      isMobileSteamExportDevice({
        userAgent: "Mozilla Android Mobile",
        platform: "Linux",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isMobileSteamExportDevice({
        userAgent: "Mozilla Android",
        platform: "Linux",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isMobileSteamExportDevice({
        userAgent: "Mozilla Safari",
        platform: "MacIntel",
        maxTouchPoints: 5,
      }),
    ).toBe(true);
  });

  it("does not exclude a Windows touch laptop", () => {
    expect(
      isMobileSteamExportDevice({
        userAgent: "Mozilla Windows NT",
        platform: "Win32",
        maxTouchPoints: 10,
      }),
    ).toBe(false);
  });
});
