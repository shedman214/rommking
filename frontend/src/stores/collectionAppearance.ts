import { defineStore } from "pinia";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import {
  DEFAULT_COLLECTION_APPEARANCE,
  normalizeCollectionAppearance,
  type CollectionAppearance,
  type CollectionAppearanceKind,
} from "@/utils/collectionAppearance";

export default defineStore("collectionAppearance", () => {
  const preferences = useUserLocalStorage<Record<string, CollectionAppearance>>(
    "settings.collectionAppearance",
    {},
  );

  function get(kind: CollectionAppearanceKind, id: string | number) {
    return normalizeCollectionAppearance(preferences.value?.[`${kind}:${id}`]);
  }

  function set(
    kind: CollectionAppearanceKind,
    id: string | number,
    value: CollectionAppearance,
  ) {
    const key = `${kind}:${id}`;
    const appearance = normalizeCollectionAppearance(value);
    const next = { ...preferences.value };
    if (
      appearance.style === DEFAULT_COLLECTION_APPEARANCE.style &&
      appearance.icon === DEFAULT_COLLECTION_APPEARANCE.icon
    ) {
      delete next[key];
    } else {
      next[key] = appearance;
    }
    preferences.value = next;
  }

  return { preferences, get, set };
});
