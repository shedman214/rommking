import { describe, expect, it } from "vitest";
import { romFixture, romMetadataFixture } from "@/utils/rom.fixtures";
import {
  planBulkMetadata,
  previewStillCurrent,
  sharedValues,
  validEdits,
} from "./bulkMetadata";

describe("bulk metadata", () => {
  const game = romFixture({
    metadatum: romMetadataFixture({ genres: ["Sports", "Action"] }),
    manual_metadata: { publishers: ["EA"] },
  });

  it("distinguishes mixed values from shared values regardless of order", () => {
    const same = romFixture({
      metadatum: romMetadataFixture({ genres: ["Action", "Sports"] }),
    });
    expect(sharedValues([game, same], "genres")).toEqual(["Sports", "Action"]);
    expect(sharedValues([game, romFixture()], "genres")).toBeNull();
  });

  it("adds and deduplicates without touching unrelated manual fields", () => {
    const plan = planBulkMetadata(game, {
      genres: { operation: "add", values: [" sports ", "Arcade"] },
    });
    expect(plan.metadata).toEqual({
      publishers: ["EA"],
      genres: ["Sports", "Action", "Arcade"],
    });
    expect(game.manual_metadata).toEqual({ publishers: ["EA"] });
  });

  it("removes only explicitly chosen values", () => {
    const plan = planBulkMetadata(game, {
      genres: { operation: "remove", values: ["sports"] },
      publishers: { operation: "keep", values: [] },
    });
    expect(plan.metadata).toEqual({ publishers: ["EA"], genres: ["Action"] });
    expect(plan.changes).toHaveLength(1);
  });

  it("supports an intentional empty override and rejects empty adds", () => {
    expect(validEdits({ genres: { operation: "add", values: [] } })).toBe(
      false,
    );
    expect(validEdits({ genres: { operation: "replace", values: [] } })).toBe(
      true,
    );
    expect(
      planBulkMetadata(game, { genres: { operation: "replace", values: [] } })
        .metadata.genres,
    ).toEqual([]);
  });

  it("detects stale previews for targeted fields", () => {
    const plan = planBulkMetadata(game, {
      genres: { operation: "add", values: ["Arcade"] },
    });
    expect(previewStillCurrent(plan, game)).toBe(true);
    expect(previewStillCurrent(plan, romFixture())).toBe(false);
  });
});
