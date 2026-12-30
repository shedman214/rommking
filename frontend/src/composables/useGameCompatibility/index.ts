import { inject, provide, ref, watch, type InjectionKey } from "vue";
import type { CompatibilitySchema } from "@/__generated__";
import api from "@/services/api";

function createGameCompatibility(getRomId: () => number | null) {
  const state = ref<CompatibilitySchema | null>(null);
  const loading = ref(false);
  const revision = ref(0);

  watch(
    [getRomId, revision],
    async ([id], _previous, onCleanup) => {
      state.value = null;
      loading.value = id !== null;
      if (id === null) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      try {
        const { data } = await api.get<CompatibilitySchema>(
          `/roms/${id}/compatibility`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) state.value = data;
      } catch {
        // A failed check remains unknown, never a successful check.
      } finally {
        if (!controller.signal.aborted) loading.value = false;
      }
    },
    { immediate: true },
  );

  return {
    state,
    loading,
    refresh: () => (revision.value += 1),
  };
}

const key: InjectionKey<ReturnType<typeof createGameCompatibility>> =
  Symbol("gameCompatibility");

export function provideGameCompatibility(getRomId: () => number | null) {
  provide(key, createGameCompatibility(getRomId));
}

export function useGameCompatibility(getRomId: () => number | null) {
  return inject(key, null) ?? createGameCompatibility(getRomId);
}
