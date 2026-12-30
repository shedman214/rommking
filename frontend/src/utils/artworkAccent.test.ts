import { describe, expect, it } from "vitest";
import { artworkAccent, loadArtworkAccent } from "./artworkAccent";

type Pixel = [number, number, number, number];

function pixels(...groups: [Pixel, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(
    groups.flatMap(([pixel, count]) =>
      Array.from({ length: count }, () => pixel).flat(),
    ),
  );
}

describe("artworkAccent", () => {
  it("chooses a dominant hue instead of averaging unrelated colors", () => {
    expect(
      artworkAccent(
        pixels([[224, 40, 40, 255], 120], [[40, 40, 224, 255], 50]),
      ),
    ).toBe("#e02828");
  });

  it("ignores black, white and transparent artwork pixels", () => {
    expect(
      artworkAccent(
        pixels(
          [[0, 0, 0, 255], 100],
          [[255, 255, 255, 255], 100],
          [[200, 10, 20, 0], 200],
          [[40, 180, 80, 255], 20],
        ),
      ),
    ).toBe("#28b450");
  });

  it("keeps the default for neutral or almost entirely grayscale art", () => {
    expect(artworkAccent(pixels([[120, 120, 120, 255], 100]))).toBe("");
    expect(
      artworkAccent(
        pixels([[120, 120, 120, 255], 200], [[40, 180, 80, 255], 2]),
      ),
    ).toBe("");
    expect(artworkAccent(new Uint8ClampedArray())).toBe("");
  });
});

describe("loadArtworkAccent", () => {
  it("does not sample external, data or cancelled URLs", async () => {
    const controller = new AbortController();
    expect(
      await loadArtworkAccent(
        "https://example.invalid/cover.jpg",
        controller.signal,
      ),
    ).toBe("");
    expect(
      await loadArtworkAccent("data:image/png;base64,AAAA", controller.signal),
    ).toBe("");
    controller.abort();
    expect(await loadArtworkAccent("/cover.jpg", controller.signal)).toBe("");
  });
});
