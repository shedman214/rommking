import { afterEach, describe, expect, it } from "vitest";
import {
  platformIconUrl,
  setCustomPlatformIcons,
  setVersionFolders,
  shippedPlatformIconUrl,
} from "@/utils/platformIcons";

afterEach(() => {
  setCustomPlatformIcons([]);
  setVersionFolders({});
});

describe("platformIconUrl (RomKing folder icons)", () => {
  it("uses the system's icon when nothing is set", () => {
    expect(platformIconUrl("gbc", "gb")).toBe(shippedPlatformIconUrl("gbc"));
  });

  it("lets a versions folder show the icon shipped for the folder", () => {
    setVersionFolders({ gb: "gbc" });
    expect(platformIconUrl("gbc", "gb")).toBe(shippedPlatformIconUrl("gb"));
    // The main system's own folder is unaffected.
    expect(platformIconUrl("gbc", "gbc")).toBe(shippedPlatformIconUrl("gbc"));
  });

  it("puts an uploaded icon first, for that folder only", () => {
    setVersionFolders({ gb: "gbc" });
    setCustomPlatformIcons([
      { fs_slug: "gb", custom_icon_url: "/assets/romm/resources/x.png" },
      { fs_slug: "gbc", custom_icon_url: null },
    ]);
    expect(platformIconUrl("gbc", "gb")).toBe("/assets/romm/resources/x.png");
    expect(platformIconUrl("gbc", "gbc")).toBe(shippedPlatformIconUrl("gbc"));
  });
});
