import { describe, expect, it } from "vitest";
import { shouldShowSteamStartHint } from "./steamLaunchAssist";

describe("Steam launch hint", () => {
  it("offers a gesture when startup stalls and policy is unknown", () => {
    expect(shouldShowSteamStartHint({ started: false, activated: false })).toBe(
      true,
    );
  });

  it("does not interrupt a successful launch", () => {
    expect(shouldShowSteamStartHint({ started: true, activated: false })).toBe(
      false,
    );
  });

  it("honors reported autoplay policy and real activation", () => {
    expect(
      shouldShowSteamStartHint({
        started: true,
        activated: false,
        autoplayPolicy: "disallowed",
      }),
    ).toBe(true);
    expect(
      shouldShowSteamStartHint({
        started: false,
        activated: false,
        autoplayPolicy: "allowed",
      }),
    ).toBe(false);
    expect(
      shouldShowSteamStartHint({
        started: false,
        activated: true,
        autoplayPolicy: "disallowed",
      }),
    ).toBe(false);
  });
});
