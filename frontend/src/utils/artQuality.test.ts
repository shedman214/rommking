import { describe, expect, it } from "vitest";
import { artQuality } from "./artQuality";

describe("artQuality", () => {
  it("rates covers by width", () => {
    expect(artQuality("cover", { width: 200, height: 280 }).level).toBe("low");
    expect(artQuality("cover", { width: 400, height: 560 }).level).toBe("ok");
    expect(artQuality("cover", { width: 600, height: 840 }).level).toBe("good");
  });

  it("holds backgrounds to screen sizes", () => {
    expect(artQuality("background", { width: 1000, height: 562 }).level).toBe(
      "low",
    );
    expect(artQuality("background", { width: 1920, height: 1080 })).toEqual({
      level: "good",
      width: 1920,
      height: 1080,
      oddShape: false,
    });
  });

  it("flags art whose shape does not fit its place", () => {
    expect(artQuality("cover", { width: 900, height: 300 }).oddShape).toBe(
      true,
    );
    expect(artQuality("cover", { width: 600, height: 860 }).oddShape).toBe(
      false,
    );
    expect(artQuality("logo", { width: 400, height: 600 }).oddShape).toBe(true);
    expect(
      artQuality("background", { width: 1000, height: 1000 }).oddShape,
    ).toBe(true);
  });

  it("treats an image with no height as an odd shape", () => {
    expect(artQuality("cover", { width: 600, height: 0 }).oddShape).toBe(true);
  });
});
