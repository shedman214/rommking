import { describe, expect, it } from "vitest";
import { isUploadedTheme, themeSongTitle } from "./themeSongs";

const names = { custom: "Custom theme", preludarr: "Preludarr theme" };

describe("themeSongTitle", () => {
  it("prefers the kept original title", () => {
    expect(
      themeSongTitle(
        { file_name: "theme-1-03-z-beat.mp3", label: "03. Z Beat" },
        0,
        names,
      ),
    ).toBe("03. Z Beat");
  });

  it("falls back to the file name, Preludarr, then a numbered name", () => {
    expect(themeSongTitle({ file_name: "theme-1-z-beat.mp3" }, 0, names)).toBe(
      "z beat",
    );
    expect(themeSongTitle({ file_name: "preludarr" }, 1, names)).toBe(
      "Preludarr theme",
    );
    expect(themeSongTitle({ file_name: "theme.mp3" }, 0, names)).toBe(
      "Custom theme",
    );
    expect(themeSongTitle({ file_name: "x.mp3" }, 2, names)).toBe(
      "Custom theme 3",
    );
  });
});

describe("isUploadedTheme", () => {
  it("is true only for songs stored as theme files", () => {
    expect(isUploadedTheme({ url: "/a", file_name: "theme-1-a.mp3" })).toBe(
      true,
    );
    expect(isUploadedTheme({ url: "/a", file_name: "preludarr" })).toBe(false);
    expect(
      isUploadedTheme({ url: "/a", file_name: "theme.mp3", file_id: 4 }),
    ).toBe(false);
  });
});
