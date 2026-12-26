import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { getBezels } from "@/services/api/alsoOn";
import { BEZEL_OFF, useGameBezels } from "./useGameBezels";

const bezelChoices = ref("{}");
vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({ bezelChoices }),
}));
vi.mock("@/services/api/alsoOn", () => ({
  getBezels: vi.fn(() =>
    Promise.resolve([
      { key: "game", label: "Game art", url: "/g.png" },
      { key: "console", label: "Console art", url: "/c.png" },
    ]),
  ),
}));

describe("useGameBezels", () => {
  it("defaults to the first border, then keeps the pick per game", async () => {
    bezelChoices.value = "{}";
    const { chosen, pick } = useGameBezels(ref(7));
    await flushPromises();

    expect(chosen.value?.key).toBe("game");
    pick.value = "console";
    expect(JSON.parse(bezelChoices.value)).toEqual({ "7": "console" });
    expect(chosen.value?.key).toBe("console");
  });

  it("steps through every border, then off, then back", async () => {
    bezelChoices.value = "{}";
    const { next, pick } = useGameBezels(ref(9));
    await flushPromises();

    expect(next()?.key).toBe("console");
    expect(next()).toBeNull();
    expect(pick.value).toBe(BEZEL_OFF);
    expect(next()?.key).toBe("game");
  });

  it("falls back to the default for an unknown or broken pick", async () => {
    bezelChoices.value = "not json";
    const { chosen } = useGameBezels(ref(3));
    await flushPromises();

    expect(chosen.value?.key).toBe("game");
  });

  it("keeps the default border on while the list can't be loaded", async () => {
    bezelChoices.value = "{}";
    vi.mocked(getBezels).mockRejectedValueOnce(new Error("offline"));
    const { chosen, pick } = useGameBezels(ref(5));
    await flushPromises();

    expect(chosen.value).toBeNull();
    expect(pick.value).not.toBe(BEZEL_OFF);
  });
});
