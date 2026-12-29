<script setup lang="ts">
// TransferPakPicker (rommking): in stream setup for Pokémon Stadium 1/2, pick
// one of your own Game Boy Pokémon saves to plug into the N64 Transfer Pak.
// The choice is kept on the server for this game and used when the stream
// starts. Renders nothing for any other game.
import { computed, ref, watch } from "vue";
import { withClock } from "@/utils/clock";
import api from "@/services/api";

interface PakSave {
  save_id: number;
  rom_id: number;
  game: string;
  file_name: string;
  updated_at: string;
}
interface PakOptions {
  available: boolean;
  generation: number | null;
  saves: PakSave[];
  chosen_save_id: number | null;
}

const props = defineProps<{ romId: number | null | undefined }>();

const options = ref<PakOptions | null>(null);
const chosen = ref<string>("");
const saving = ref(false);
const error = ref("");

watch(
  () => props.romId,
  async (id) => {
    options.value = null;
    if (!id) return;
    try {
      const { data } = await api.get<PakOptions>(
        `/rommking/roms/${id}/transferpak`,
      );
      if (props.romId !== id) return;
      options.value = data;
      chosen.value = data.chosen_save_id ? String(data.chosen_save_id) : "";
    } catch {
      options.value = null;
    }
  },
  { immediate: true },
);

const games = computed(() =>
  options.value?.generation === 2
    ? "Red, Blue, Yellow, Gold, Silver or Crystal"
    : "Red, Blue or Yellow",
);

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString(
        undefined,
        withClock({
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }),
      );
}

async function choose(value: string): Promise<void> {
  if (!props.romId) return;
  chosen.value = value;
  saving.value = true;
  error.value = "";
  try {
    await api.put(`/rommking/roms/${props.romId}/transferpak`, {
      save_id: value ? Number(value) : null,
    });
  } catch {
    error.value = "Couldn't save your choice. Try again.";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div v-if="options?.available" class="rk-tpak" data-testid="transferpak">
    <span id="rk-tpak-label" class="rk-tpak__label">
      🎮 Transfer Pak (Game Boy cartridge)
    </span>
    <select
      id="rk-tpak-select"
      aria-labelledby="rk-tpak-label"
      class="rk-tpak__select"
      :value="chosen"
      :disabled="saving"
      @change="choose(($event.target as HTMLSelectElement).value)"
    >
      <option value="">No cartridge</option>
      <option
        v-for="s in options.saves"
        :key="s.save_id"
        :value="String(s.save_id)"
      >
        {{ s.game }} · saved {{ when(s.updated_at) }}
      </option>
    </select>
    <span class="r-stream__setup-hint">
      <template v-if="options.saves.length">
        Plug in your Pokémon {{ games }} save to use your own Pokémon in
        Stadium. Changes Stadium makes to the cartridge aren't saved back yet.
      </template>
      <template v-else>
        Play Pokémon {{ games }} in RomKing first: your saves from it show up
        here.
      </template>
    </span>
    <span v-if="error" class="rk-tpak__error" role="alert">{{ error }}</span>
  </div>
</template>

<style scoped>
.rk-tpak {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rk-tpak__label {
  font-size: 14px;
  font-weight: 600;
}
.rk-tpak__select {
  min-height: 40px;
  padding: 8px 10px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 10px;
  background: var(--r-color-panel);
  color: var(--r-color-fg);
  font: inherit;
  font-size: 14px;
}
.rk-tpak__error {
  color: var(--r-color-danger);
  font-size: 13px;
}
</style>
