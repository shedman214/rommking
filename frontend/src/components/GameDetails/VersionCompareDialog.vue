<script setup lang="ts">
// rommking: Game Version Comparison. Every copy of this game in the library
// (other regions and revisions on the same platform, and the same game on
// other platforms) as side-by-side cards with the same rows in the same
// order, so values line up across a wide screen and stack on a phone.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { RButton, RDialog, RIcon, RSwitch, RTag } from "@/lib";
import { ROUTES } from "@/plugins/router";
import {
  getVersions,
  type GameVersion,
  type VersionComparison,
} from "@/services/api/versionCompare";
import { formatBytes } from "@/utils";
import {
  differingFields,
  VERSION_FIELDS,
  versionValue,
  type VersionField,
  type VersionText,
} from "@/utils/versionCompare";

const show = defineModel<boolean>({ required: true });
const props = defineProps<{ romId: number }>();
const { t, locale } = useI18n();
const { mdAndUp } = useBreakpoint();

const data = ref<VersionComparison | null>(null);
const loading = ref(false);
const failed = ref(false);
const onlyDifferences = ref(false);
let generation = 0;

watch(
  [show, () => props.romId],
  async ([open, id]) => {
    const token = ++generation;
    if (!open) return;
    data.value = null;
    failed.value = false;
    loading.value = true;
    try {
      const result = await getVersions(id);
      if (token === generation) data.value = result;
    } catch {
      if (token === generation) failed.value = true;
    } finally {
      if (token === generation) loading.value = false;
    }
  },
  { immediate: true },
);

const dateFormat = computed(
  () =>
    new Intl.DateTimeFormat(locale.value.replace("_", "-"), {
      dateStyle: "medium",
    }),
);
const text = computed<VersionText>(() => ({
  none: "—",
  yes: t("rom.versions-yes"),
  no: t("rom.versions-no"),
  browser: t("rom.versions-play-browser"),
  stream: t("rom.versions-play-stream"),
  notPlayable: t("rom.versions-play-none"),
  hashMatch: t("rom.versions-hash-match"),
  achievements: (n) => t("rom.versions-achievements-n", { n }, n),
  raSet: t("rom.versions-ra-set"),
  bytes: (n) => formatBytes(n, 1),
  revision: (rev) => t("rom.versions-revision-n", { rev }),
  date: (iso) => dateFormat.value.format(new Date(iso)),
}));

const versions = computed<GameVersion[]>(() => data.value?.versions ?? []);
const differing = computed(() => differingFields(versions.value, text.value));
const fields = computed<VersionField[]>(() =>
  onlyDifferences.value && versions.value.length > 1
    ? differing.value
    : [...VERSION_FIELDS],
);
const suggested = computed(
  () =>
    versions.value.find((v) => v.rom_id === data.value?.suggested_id) ?? null,
);
const fieldLabel = (field: VersionField) =>
  t(
    `rom.versions-field-${field.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
  );
const reasonLabel = (reason: string) =>
  t(`rom.versions-reason-${reason.replace(/_/g, "-")}`);
const relationLabel = (v: GameVersion) =>
  t(`rom.versions-relation-${v.relation}`);
const romLink = (id: number) => ({
  name: ROUTES.ROM,
  params: { rom: String(id) },
});
</script>

<template>
  <RDialog
    v-model="show"
    icon="mdi-compare-horizontal"
    :width="mdAndUp ? 1100 : '95vw'"
    scroll-content
  >
    <template #header>{{ t("rom.versions-title") }}</template>
    <template #content>
      <div class="r-vc">
        <p v-if="loading" class="r-vc__muted">{{ t("common.loading") }}</p>
        <p v-else-if="failed" class="r-vc__muted" role="alert">
          {{ t("rom.versions-load-failed") }}
        </p>
        <template v-else-if="data">
          <div class="r-vc__bar">
            <p class="r-vc__muted">
              {{
                t("rom.versions-intro", { n: versions.length }, versions.length)
              }}
            </p>
            <RSwitch
              v-if="versions.length > 1"
              v-model="onlyDifferences"
              size="small"
              :label="t('rom.versions-only-differences')"
            />
          </div>
          <section v-if="suggested" class="r-vc__suggest" aria-live="polite">
            <RIcon
              icon="mdi-star-circle-outline"
              size="22"
              class="r-vc__star"
            />
            <div class="r-vc__suggest-text">
              <strong>
                {{
                  t("rom.versions-suggested-pick", {
                    name: suggested.file_name,
                  })
                }}
              </strong>
              <span class="r-vc__muted">
                {{ suggested.platform_name }}
                <template v-if="data.reasons.length">
                  · {{ data.reasons.map(reasonLabel).join(" · ") }}
                </template>
              </span>
            </div>
            <RButton
              v-if="suggested.rom_id !== romId"
              variant="flat"
              color="primary"
              size="small"
              :to="romLink(suggested.rom_id)"
              @click="show = false"
            >
              {{ t("rom.versions-open") }}
            </RButton>
          </section>
          <p
            v-if="onlyDifferences && versions.length > 1 && !fields.length"
            class="r-vc__muted"
          >
            {{ t("rom.versions-all-same") }}
          </p>
          <ul class="r-vc__grid">
            <li
              v-for="v in versions"
              :key="v.rom_id"
              class="r-vc__card"
              :class="{
                'r-vc__card--this': v.relation === 'this',
                'r-vc__card--pick': v.rom_id === data.suggested_id,
              }"
            >
              <div class="r-vc__tags">
                <RTag
                  size="x-small"
                  :tone="v.relation === 'this' ? 'brand' : 'neutral'"
                  :text="relationLabel(v)"
                />
                <RTag
                  v-if="v.rom_id === data.suggested_id"
                  size="x-small"
                  tone="success"
                  prepend-icon="mdi-star"
                  :text="t('rom.versions-suggested')"
                />
                <RTag
                  v-if="v.is_main"
                  size="x-small"
                  tone="info"
                  prepend-icon="mdi-bookmark-box"
                  :text="t('rom.default-version')"
                />
              </div>
              <h3 class="r-vc__name" :title="v.file_name">{{ v.file_name }}</h3>
              <dl class="r-vc__rows">
                <div v-for="field in fields" :key="field" class="r-vc__row">
                  <dt>{{ fieldLabel(field) }}</dt>
                  <dd
                    :class="{
                      'r-vc__diff':
                        versions.length > 1 && differing.includes(field),
                    }"
                  >
                    {{ versionValue(v, field, text) }}
                  </dd>
                </div>
              </dl>
              <RButton
                v-if="v.relation !== 'this'"
                variant="outlined"
                size="small"
                prepend-icon="mdi-open-in-app"
                class="r-vc__open"
                :to="romLink(v.rom_id)"
                @click="show = false"
              >
                {{ t("rom.versions-open") }}
              </RButton>
            </li>
          </ul>
          <p class="r-vc__muted r-vc__note">{{ t("rom.versions-note") }}</p>
        </template>
      </div>
    </template>
    <template #footer>
      <RButton variant="text" @click="show = false">
        {{ t("common.close") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-vc {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
  min-width: 0;
}
.r-vc__muted {
  margin: 0;
  color: var(--r-color-fg-muted);
  font-size: var(--r-font-size-sm);
}
.r-vc__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--r-space-2);
}
.r-vc__suggest {
  display: flex;
  align-items: center;
  gap: var(--r-space-3);
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-card);
  background: var(--r-color-bg-elevated);
}
.r-vc__star {
  flex: none;
  color: var(--r-color-brand-primary);
}
.r-vc__suggest-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-vc__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: var(--r-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-vc__card {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  min-width: 0;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-card);
  background: var(--r-color-bg-elevated);
}
.r-vc__card--this {
  border-color: var(--r-color-brand-primary);
}
.r-vc__card--pick {
  box-shadow: 0 0 0 1px var(--r-color-brand-primary);
}
.r-vc__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-1);
}
.r-vc__name {
  margin: 0;
  font-size: var(--r-font-size-md);
  font-weight: var(--r-font-weight-semibold);
  overflow-wrap: anywhere;
}
.r-vc__rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
}
.r-vc__row {
  display: grid;
  grid-template-columns: minmax(0, 9rem) minmax(0, 1fr);
  gap: var(--r-space-2);
  padding: 3px 0;
  border-bottom: 1px solid var(--r-color-border);
  font-size: var(--r-font-size-sm);
}
.r-vc__row dt {
  color: var(--r-color-fg-muted);
}
.r-vc__row dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.r-vc__diff {
  font-weight: var(--r-font-weight-semibold);
}
.r-vc__open {
  align-self: flex-start;
  margin-top: auto;
}
.r-vc__note {
  font-size: var(--r-font-size-xs);
}
</style>
