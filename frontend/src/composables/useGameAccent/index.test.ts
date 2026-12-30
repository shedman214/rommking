import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref, type Ref } from "vue";
import { gameArtworkAccent } from "@/utils/themePalette";
import { useGameAccent } from "./index";

const enabled = ref(false);
vi.mock("@/composables/useUserLocalStorage", () => ({
  useUserLocalStorage: () => enabled,
}));

const { load } = vi.hoisted(() => ({
  load: vi.fn<(url: string, signal: AbortSignal) => Promise<string>>(),
}));
vi.mock("@/utils/artworkAccent", () => ({ loadArtworkAccent: load }));

function deferred() {
  let finish!: (accent: string) => void;
  const promise = new Promise<string>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

const scopes: ReturnType<typeof effectScope>[] = [];
function mountAccent(cover: Readonly<Ref<string | null>>) {
  const scope = effectScope();
  scopes.push(scope);
  scope.run(() => useGameAccent(cover));
  return scope;
}

beforeEach(() => {
  gameArtworkAccent.value = "";
  enabled.value = false;
  load.mockReset();
});

afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
});

describe("useGameAccent", () => {
  it("loads only when enabled and restores on disable", async () => {
    load.mockResolvedValue("#e02828");
    mountAccent(ref("/first.jpg"));
    expect(load).not.toHaveBeenCalled();

    enabled.value = true;
    await Promise.resolve();
    expect(gameArtworkAccent.value).toBe("#e02828");

    enabled.value = false;
    expect(gameArtworkAccent.value).toBe("");
  });

  it("ignores a stale image when navigating to another game", async () => {
    enabled.value = true;
    const first = deferred();
    const second = deferred();
    load.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const cover = ref<string | null>("/first.jpg");
    const scope = mountAccent(cover);
    cover.value = "/second.jpg";
    expect(load.mock.calls[0]![1].aborted).toBe(true);
    second.finish("#28b450");
    await Promise.resolve();
    first.finish("#e02828");
    await Promise.resolve();
    expect(gameArtworkAccent.value).toBe("#28b450");
    scope.stop();
    expect(gameArtworkAccent.value).toBe("");
  });

  it("does not let a disposed view clear the new view's accent", async () => {
    enabled.value = true;
    load.mockResolvedValueOnce("#e02828").mockResolvedValueOnce("#28b450");
    const first = mountAccent(ref("/first.jpg"));
    const second = mountAccent(ref("/second.jpg"));
    await Promise.resolve();
    first.stop();
    expect(gameArtworkAccent.value).toBe("#28b450");
    second.stop();
    expect(gameArtworkAccent.value).toBe("");
  });
});
