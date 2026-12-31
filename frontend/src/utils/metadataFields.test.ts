import { describe, expect, it } from "vitest";
import { metadataFieldLabel, metadataValueText } from "./metadataFields";

const t = (key: string, n?: number) => (n ? `${key}#${n}` : key);

describe("metadata field labels", () => {
  it("uses the game page's labels, and the raw key for unknown fields", () => {
    expect(metadataFieldLabel("game_modes", t)).toBe("rom.game-modes#2");
    expect(metadataFieldLabel("something_new", t)).toBe("something new");
  });

  it("shows empty values as automatic and lists as text", () => {
    expect(metadataValueText("genres", null, t)).toBe(
      "gallery.bulk-edit-automatic",
    );
    expect(metadataValueText("genres", [], t)).toBe(
      "gallery.bulk-edit-automatic",
    );
    expect(metadataValueText("genres", ["Sports", "Racing"], t)).toBe(
      "Sports, Racing",
    );
  });

  it("labels release types, falling back to the stored value", () => {
    const known = (key: string) =>
      key === "rom.release-type-hack" ? "Hack" : key;
    expect(metadataValueText("release_types", ["hack", "odd"], known)).toBe(
      "Hack, odd",
    );
  });
});
