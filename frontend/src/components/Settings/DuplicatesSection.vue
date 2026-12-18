<script setup lang="ts">
// DuplicatesSection: every set of byte-identical ROM files in the library
// (same platform, same SHA-1), e.g. a game imported twice as "Game (USA)" and
// "Game (USA) (1)". Read-only: each entry links to its game page, where the
// duplicate notice offers to merge the copies (moving saves first).
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { REmptyState, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import duplicatesApi from "@/services/api/duplicates";
import romApi from "@/services/api/rom";

interface Row {
  id: number;
  name: string;
  fsName: string;
  platform: string;
}

const { t } = useI18n();
const loading = ref(true);
const error = ref("");
const groups = ref<Row[][]>([]);

onMounted(async () => {
  try {
    const { data } = await duplicatesApi.getDuplicateGroups();
    const out: Row[][] = [];
    for (const ids of data) {
      const roms = await Promise.all(
        ids.map((romId) =>
          romApi
            .getRomSimple({ romId })
            .then(({ data: r }) => ({
              id: r.id,
              name: r.name ?? r.fs_name,
              fsName: r.fs_name,
              platform: r.platform_display_name,
            }))
            .catch(() => null),
        ),
      );
      const visible = roms.filter((r): r is Row => r !== null);
      if (visible.length > 1) out.push(visible);
    }
    groups.value = out;
  } catch (e) {
    error.value = String(e);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <SettingsSection
    :title="t('settings.duplicates-title')"
    icon="mdi-content-duplicate"
  >
    <div class="r-dupes">
      <p class="r-dupes__intro">{{ t("settings.duplicates-intro") }}</p>
      <p v-if="loading" class="r-dupes__muted">{{ t("common.loading") }}</p>
      <p v-else-if="error" class="r-dupes__muted">{{ error }}</p>
      <REmptyState
        v-else-if="groups.length === 0"
        icon="mdi-check-circle-outline"
        :title="t('settings.duplicates-none')"
      />
      <ul v-else class="r-dupes__list">
        <li v-for="(group, i) in groups" :key="i" class="r-dupes__group">
          <div class="r-dupes__head">
            <RIcon icon="mdi-content-duplicate" size="16" />
            <strong>{{ group[0]!.name }}</strong>
            <span class="r-dupes__muted">· {{ group[0]!.platform }}</span>
          </div>
          <ul class="r-dupes__files">
            <li v-for="row in group" :key="row.id">
              <RouterLink :to="{ name: ROUTES.ROM, params: { rom: row.id } }">
                {{ row.fsName }}
              </RouterLink>
            </li>
          </ul>
        </li>
      </ul>
    </div>
  </SettingsSection>
</template>

<style scoped>
/* Same inset as the section header, so text and rows line up with it. */
.r-dupes {
  padding: 12px 16px 16px;
}
.r-dupes__intro {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--r-color-fg-muted);
}
.r-dupes__muted {
  color: var(--r-color-fg-muted);
  font-size: 13px;
}
.r-dupes__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.r-dupes__group {
  padding: 10px 14px;
  border-radius: var(--r-radius-md, 8px);
  background: var(--r-color-bg-elevated);
}
.r-dupes__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.r-dupes__files {
  margin: 6px 0 0 24px;
  padding: 0;
  font-size: 13px;
}
.r-dupes__files a {
  color: inherit;
}
</style>
