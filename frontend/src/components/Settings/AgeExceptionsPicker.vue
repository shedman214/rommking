<script setup lang="ts">
// AgeExceptionsPicker (rommking): games this user may play despite their age
// limit (e.g. Mortal Kombat for a kid's account limited to Teen). Admin only;
// each change is saved straight away.
import { ref, watch } from "vue";
import { RButton, RIcon } from "@/lib";
import api from "@/services/api";
import romApi from "@/services/api/rom";

const props = defineProps<{ userId: number }>();

interface Game {
  rom_id: number;
  name: string;
  platform: string;
  min_age: number | null;
}
const games = ref<Game[]>([]);
const busy = ref(false);
const query = ref("");
const results = ref<{ id: number; name: string; platform: string }[]>([]);
let searchTimer: number | undefined;

watch(
  () => props.userId,
  async (id) => {
    games.value = [];
    try {
      const { data } = await api.get<Game[]>(
        `/rommking/users/${id}/age-exceptions`,
      );
      if (props.userId === id) games.value = data;
    } catch {
      games.value = [];
    }
  },
  { immediate: true },
);

watch(query, (q) => {
  window.clearTimeout(searchTimer);
  if (q.trim().length < 2) {
    results.value = [];
    return;
  }
  searchTimer = window.setTimeout(() => void search(q.trim()), 300);
});

async function search(q: string) {
  try {
    const { data } = await romApi.getRoms({ searchTerm: q, limit: 8 });
    results.value = data.items.map((r) => ({
      id: r.id,
      name: r.name || r.fs_name,
      platform: r.platform_display_name,
    }));
  } catch {
    results.value = [];
  }
}

async function save(ids: number[]) {
  busy.value = true;
  try {
    const { data } = await api.put<Game[]>(
      `/rommking/users/${props.userId}/age-exceptions`,
      { rom_ids: ids },
    );
    games.value = data;
  } finally {
    busy.value = false;
  }
}
function add(id: number) {
  query.value = "";
  results.value = [];
  if (games.value.some((g) => g.rom_id === id)) return;
  void save([...games.value.map((g) => g.rom_id), id]);
}
function remove(id: number) {
  void save(games.value.map((g) => g.rom_id).filter((x) => x !== id));
}
</script>

<template>
  <section class="r-agex" aria-labelledby="r-agex-title">
    <h4 id="r-agex-title" class="r-agex__title">
      <RIcon icon="mdi-shield-check-outline" size="14" />
      Allowed anyway
    </h4>
    <p class="r-agex__hint">
      Games this user can play even though they're rated above their age limit.
      Saved straight away.
    </p>
    <ul v-if="games.length" class="r-agex__list">
      <li v-for="g in games" :key="g.rom_id" class="r-agex__chip">
        <span class="r-agex__name">{{ g.name }}</span>
        <span class="r-agex__meta"
          >{{ g.platform }}{{ g.min_age ? ` · ${g.min_age}+` : "" }}</span
        >
        <RButton
          icon="mdi-close"
          variant="text"
          size="x-small"
          :disabled="busy"
          :aria-label="`Remove ${g.name}`"
          @click="remove(g.rom_id)"
        />
      </li>
    </ul>
    <label class="r-agex__search" for="r-agex-search">
      <span class="r-agex__sr">Add a game</span>
      <input
        id="r-agex-search"
        v-model="query"
        type="search"
        placeholder="Search a game to allow…"
        autocomplete="off"
      />
    </label>
    <ul v-if="results.length" class="r-agex__results">
      <li v-for="r in results" :key="r.id">
        <button type="button" :disabled="busy" @click="add(r.id)">
          <RIcon icon="mdi-plus" size="14" />
          {{ r.name }} <span class="r-agex__meta">{{ r.platform }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.r-agex {
  margin-top: 12px;
}
.r-agex__title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 4px;
  font-size: 13px;
}
.r-agex__hint {
  margin: 0 0 8px;
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
.r-agex__list,
.r-agex__results {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
}
.r-agex__chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 4px 2px 10px;
  border: 1px solid var(--r-color-border);
  border-radius: 999px;
  background: var(--r-color-surface);
  font-size: 12px;
}
.r-agex__name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.r-agex__meta {
  color: var(--r-color-fg-secondary);
  font-size: 11px;
}
.r-agex__search input {
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border: 1px solid var(--r-color-border-strong);
  border-radius: 8px;
  background: var(--r-color-surface);
  color: inherit;
  font: inherit;
}
.r-agex__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.r-agex__results {
  flex-direction: column;
  margin-top: 6px;
}
.r-agex__results button {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: var(--r-color-surface);
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.r-agex__results button:hover {
  background: var(--r-color-surface-hover);
}
</style>
