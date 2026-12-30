import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { setStorageUser } from "@/composables/useUserLocalStorage";
import storeCollectionAppearance from "@/stores/collectionAppearance";
import {
  DEFAULT_COLLECTION_APPEARANCE,
  normalizeCollectionAppearance,
} from "@/utils/collectionAppearance";

const STORAGE_KEY = "settings.collectionAppearance";

beforeEach(() => {
  setStorageUser(1);
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(`user:1:${STORAGE_KEY}`);
  localStorage.removeItem(`user:2:${STORAGE_KEY}`);
});

afterEach(() => {
  storeCollectionAppearance().$dispose();
  setStorageUser(null);
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(`user:1:${STORAGE_KEY}`);
  localStorage.removeItem(`user:2:${STORAGE_KEY}`);
});

describe("collection appearance", () => {
  it("rejects invalid saved styles and icon names", () => {
    expect(
      normalizeCollectionAppearance({ style: "unknown", icon: "invalid" }),
    ).toEqual(DEFAULT_COLLECTION_APPEARANCE);
  });

  it("distinguishes collection kinds and resets to the original art", () => {
    const store = storeCollectionAppearance();
    const custom = { style: "folder", icon: "mdi-trophy-outline" } as const;
    store.set("smart", 1, custom);
    expect(store.get("smart", 1)).toEqual(custom);
    expect(store.get("regular", 1)).toEqual(DEFAULT_COLLECTION_APPEARANCE);
    store.set("smart", 1, DEFAULT_COLLECTION_APPEARANCE);
    expect(store.get("smart", 1)).toEqual(DEFAULT_COLLECTION_APPEARANCE);
    expect(store.preferences).toEqual({});
  });

  it("keeps preferences separate between accounts", async () => {
    const store = storeCollectionAppearance();
    const custom = { style: "icon", icon: "mdi-heart-outline" } as const;
    store.set("regular", 1, custom);
    await nextTick();

    setStorageUser(2);
    await nextTick();
    expect(store.get("regular", 1)).toEqual(DEFAULT_COLLECTION_APPEARANCE);

    setStorageUser(1);
    await nextTick();
    expect(store.get("regular", 1)).toEqual(custom);
  });
});
