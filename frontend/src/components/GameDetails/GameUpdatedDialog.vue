<script setup lang="ts">
// "This game has been updated": shown once per player when they open a hack
// or mod that got a new version since they last saw or played it.
import { useI18n } from "vue-i18n";
import { RButton, RDialog } from "@/lib";
import type { GameUpdate } from "@/services/api/gameUpdates";

const show = defineModel<boolean>({ required: true });
defineProps<{ update: GameUpdate; gameName: string }>();
const emit = defineEmits<{ details: [] }>();
const { t } = useI18n();
const MAX_SHOWN = 8;
</script>

<template>
  <RDialog v-model="show" icon="mdi-new-box" :width="520">
    <template #header>{{ t("rom.game-updated-title") }}</template>
    <template #content>
      <div class="r-game-updated">
        <p class="r-game-updated__lead">
          {{
            t("rom.game-updated-lead", {
              game: gameName,
              version: update.version,
            })
          }}
        </p>
        <p v-if="update.title" class="r-game-updated__title">
          {{ update.title }}
        </p>
        <template v-if="update.notes.length">
          <h3 class="r-game-updated__heading">
            {{ t("rom.game-updated-new") }}
          </h3>
          <ul class="r-game-updated__notes">
            <li
              v-for="(line, index) in update.notes.slice(0, MAX_SHOWN)"
              :key="index"
            >
              {{ line }}
            </li>
          </ul>
          <p
            v-if="update.notes.length > MAX_SHOWN"
            class="r-game-updated__more"
          >
            {{
              t("rom.game-updated-more", {
                count: update.notes.length - MAX_SHOWN,
              })
            }}
          </p>
        </template>
      </div>
    </template>
    <template #footer>
      <RButton variant="text" @click="emit('details')">
        {{ t("rom.game-updated-history") }}
      </RButton>
      <RButton @click="show = false">{{ t("rom.game-updated-ok") }}</RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-game-updated {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
}
.r-game-updated__lead,
.r-game-updated__title,
.r-game-updated__more {
  margin: 0;
}
.r-game-updated__title {
  font-weight: 600;
}
.r-game-updated__more {
  color: var(--r-color-fg-secondary);
}
.r-game-updated__heading {
  margin: var(--r-space-2) 0 0;
  font-size: 0.95rem;
}
.r-game-updated__notes {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-1);
  margin: 0;
  padding-left: 1.25rem;
}
</style>
