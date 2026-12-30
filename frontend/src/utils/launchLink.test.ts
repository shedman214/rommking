import { describe, expect, it, vi } from "vitest";
import { canWriteNfc, launchLink, writeNfcTag } from "./launchLink";

describe("launchLink", () => {
  it("points at the launch route on this server", () => {
    expect(launchLink(42, "https://games.example")).toBe(
      "https://games.example/launch/42",
    );
  });
});

describe("Web NFC", () => {
  it("is unavailable without NDEFReader", async () => {
    const win = {} as Window;
    expect(canWriteNfc(win)).toBe(false);
    await expect(writeNfcTag("x", win)).rejects.toThrow();
  });

  it("writes the link as a single URL record", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const win = {
      NDEFReader: class {
        write = write;
      },
    } as unknown as Window;
    expect(canWriteNfc(win)).toBe(true);
    await writeNfcTag("https://games.example/launch/7", win);
    expect(write).toHaveBeenCalledWith({
      records: [{ recordType: "url", data: "https://games.example/launch/7" }],
    });
  });
});
