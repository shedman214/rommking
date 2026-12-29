<script setup lang="ts">
// LibraryHealthSection (rommking): what's missing in the library — games with
// no metadata match, no cover, no description, no page logo/background, and
// files gone from disk — each with a fix: open the game to match/edit it, or
// fetch its logo + background from SteamGridDB (one game, or all of them).
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { FailingGameSchema } from "@/__generated__";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RIcon, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import api from "@/services/api";
import healthApi, {
  type HealthBucket,
  type LibraryHealth,
} from "@/services/api/libraryHealth";
import storePermissions from "@/stores/permissions";
import { toError } from "@/utils/toError";

const { t } = useI18n();
const snackbar = useSnackbar();
const permissions = storePermissions();
const data = ref<LibraryHealth | null>(null);
const loading = ref(false);
const open = ref<string | null>(null);
const fixing = ref<Set<number>>(new Set());
let poll: ReturnType<typeof setInterval> | null = null;

async function load() {
  loading.value = true;
  try {
    data.value = await healthApi.get();
    if (data.value.bulk.running) startPoll();
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    loading.value = false;
  }
}
const failures = ref<FailingGameSchema[]>([]);
async function loadFailures() {
  if (!permissions.isAdmin) return;
  failures.value = await api
    .get<FailingGameSchema[]>("/compatibility/launch-failures")
    .then(({ data }) => data)
    .catch(() => []);
}

onMounted(() => {
  void load();
  void loadFailures();
});
onBeforeUnmount(() => poll && clearInterval(poll));

function startPoll() {
  if (poll) return;
  poll = setInterval(() => void pollOnce(), 3000);
}

async function pollOnce() {
  const fresh = await healthApi.get().catch(() => null);
  if (!fresh) return;
  data.value = fresh;
  if (!fresh.bulk.running && poll) {
    clearInterval(poll);
    poll = null;
    snackbar.success(
      t("settings.health-art-all-done", { n: fresh.bulk.saved }),
    );
  }
}

interface Check {
  id: keyof Pick<
    LibraryHealth,
    | "unmatched"
    | "no_cover"
    | "no_summary"
    | "no_page_art"
    | "ra_hash_unlinked"
    | "ra_link_no_hash"
    | "ra_hash_unconfirmed"
  >;
  icon: string;
  title: string;
  hint: string;
  fix: "open" | "art";
}
const checks = computed<Check[]>(() => [
  {
    id: "no_page_art",
    icon: "mdi-image-filter-hdr",
    title: t("settings.health-no-art"),
    hint: t("settings.health-no-art-hint"),
    fix: "art",
  },
  {
    id: "unmatched",
    icon: "mdi-help-circle-outline",
    title: t("settings.health-unmatched"),
    hint: t("settings.health-unmatched-hint"),
    fix: "open",
  },
  {
    id: "no_cover",
    icon: "mdi-image-off-outline",
    title: t("settings.health-no-cover"),
    hint: t("settings.health-open-hint"),
    fix: "open",
  },
  {
    id: "no_summary",
    icon: "mdi-text-box-remove-outline",
    title: t("settings.health-no-summary"),
    hint: t("settings.health-open-hint"),
    fix: "open",
  },
  {
    id: "ra_hash_unlinked",
    icon: "mdi-link-off",
    title: t("settings.health-ra-hash-unlinked"),
    hint: t("settings.health-ra-diagnostic-hint"),
    fix: "open",
  },
  {
    id: "ra_link_no_hash",
    icon: "mdi-file-question-outline",
    title: t("settings.health-ra-link-no-hash"),
    hint: t("settings.health-ra-diagnostic-hint"),
    fix: "open",
  },
  {
    id: "ra_hash_unconfirmed",
    icon: "mdi-help-circle-outline",
    title: t("settings.health-ra-hash-unconfirmed"),
    hint: t("settings.health-ra-diagnostic-hint"),
    fix: "open",
  },
]);

function bucket(id: Check["id"]): HealthBucket {
  return data.value?.[id] ?? { count: 0, items: [] };
}

async function fixArt(romId: number) {
  fixing.value = new Set(fixing.value).add(romId);
  try {
    const r = await healthApi.fetchArt(romId);
    if (r.logo || r.background) {
      snackbar.success(t("settings.health-art-saved"));
      await load();
    } else {
      snackbar.warning(
        r.matched
          ? t("settings.health-art-none")
          : t("settings.health-art-nomatch"),
      );
    }
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    const next = new Set(fixing.value);
    next.delete(romId);
    fixing.value = next;
  }
}

async function fixAllArt() {
  try {
    const s = await healthApi.fetchAllArt();
    if (data.value) data.value.bulk = s;
    startPoll();
  } catch (e) {
    snackbar.error(toError(e).message);
  }
}
</script>

<template>
  <SettingsSection :title="t('settings.health-title')" icon="mdi-heart-pulse">
    <div class="r-health">
      <p class="r-health__intro">{{ t("settings.health-intro") }}</p>
      <div v-if="loading && !data" class="r-health__loading"><RSpinner /></div>
      <template v-else-if="data">
        <div class="r-health__summary">
          <span>
            <strong>{{ data.total }}</strong> {{ t("settings.health-games") }}
          </span>
          <span>
            {{
              t("settings.health-ra-confirmed", { n: data.ra_hash_confirmed })
            }}
          </span>
          <RouterLink
            v-if="data.missing_from_disk"
            :to="{ name: ROUTES.LIBRARY_MANAGEMENT, query: { tab: 'missing' } }"
            class="r-health__warn"
          >
            <RIcon icon="mdi-file-alert-outline" size="16" />
            {{
              t("settings.health-missing-disk", { n: data.missing_from_disk })
            }}
          </RouterLink>
        </div>

        <div v-for="c in checks" :key="c.id" class="r-health__check">
          <button
            type="button"
            class="r-health__row"
            :aria-expanded="open === c.id"
            :disabled="bucket(c.id).count === 0"
            @click="open = open === c.id ? null : c.id"
          >
            <RIcon
              :icon="bucket(c.id).count ? c.icon : 'mdi-check-circle-outline'"
              size="20"
              :class="
                bucket(c.id).count ? 'r-health__ic--bad' : 'r-health__ic--ok'
              "
            />
            <span class="r-health__title">{{ c.title }}</span>
            <span
              class="r-health__count"
              :class="{ 'r-health__count--ok': !bucket(c.id).count }"
              >{{ bucket(c.id).count }}</span
            >
            <RIcon
              v-if="bucket(c.id).count"
              :icon="open === c.id ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              size="18"
            />
          </button>
          <div v-if="open === c.id" class="r-health__body">
            <p class="r-health__hint">{{ c.hint }}</p>
            <div
              v-if="c.fix === 'art' && permissions.isAdmin"
              class="r-health__bulk"
            >
              <RButton
                size="small"
                variant="outlined"
                prepend-icon="mdi-download-multiple"
                :loading="data.bulk.running"
                @click="fixAllArt"
              >
                {{ t("settings.health-art-all") }}
              </RButton>
              <span v-if="data.bulk.running" class="r-health__muted">
                {{
                  t("settings.health-art-progress", {
                    done: data.bulk.done,
                    total: data.bulk.total,
                  })
                }}
              </span>
            </div>
            <ul class="r-health__list">
              <li v-for="g in bucket(c.id).items" :key="g.id">
                <RouterLink
                  :to="{ name: ROUTES.ROM, params: { rom: g.id } }"
                  class="r-health__game"
                >
                  <img v-if="g.cover" :src="g.cover" alt="" loading="lazy" />
                  <span v-else class="r-health__nocover" />
                  <span class="r-health__gtext">
                    <span class="r-health__gname">{{ g.name }}</span>
                    <span class="r-health__muted">{{ g.platform }}</span>
                  </span>
                </RouterLink>
                <RButton
                  v-if="c.fix === 'art'"
                  size="small"
                  variant="text"
                  prepend-icon="mdi-auto-fix"
                  :loading="fixing.has(g.id)"
                  @click="fixArt(g.id)"
                >
                  {{ t("settings.health-fetch-art") }}
                </RButton>
              </li>
            </ul>
            <p
              v-if="bucket(c.id).count > bucket(c.id).items.length"
              class="r-health__muted"
            >
              {{
                t("settings.health-more", {
                  n: bucket(c.id).count - bucket(c.id).items.length,
                })
              }}
            </p>
          </div>
        </div>

        <div v-if="permissions.isAdmin" class="r-health__check">
          <button
            type="button"
            class="r-health__row"
            :aria-expanded="open === 'launch'"
            :disabled="failures.length === 0"
            @click="open = open === 'launch' ? null : 'launch'"
          >
            <RIcon
              :icon="
                failures.length
                  ? 'mdi-alert-circle-outline'
                  : 'mdi-check-circle-outline'
              "
              size="20"
              :class="
                failures.length ? 'r-health__ic--bad' : 'r-health__ic--ok'
              "
            />
            <span class="r-health__title">
              {{ t("settings.health-launch-failures") }}
            </span>
            <span
              class="r-health__count"
              :class="{ 'r-health__count--ok': !failures.length }"
              >{{ failures.length }}</span
            >
            <RIcon
              v-if="failures.length"
              :icon="open === 'launch' ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              size="18"
            />
          </button>
          <div v-if="open === 'launch'" class="r-health__body">
            <p class="r-health__hint">
              {{ t("settings.health-launch-failures-hint") }}
            </p>
            <ul class="r-health__list">
              <li v-for="g in failures" :key="g.rom_id">
                <RouterLink
                  :to="{ name: ROUTES.ROM, params: { rom: g.rom_id } }"
                  class="r-health__game"
                >
                  <span class="r-health__gtext">
                    <span class="r-health__gname">
                      {{ g.name }} ({{ g.failures }}×)
                    </span>
                    <span class="r-health__muted">
                      {{ g.platform_name }} · {{ g.detail }}
                    </span>
                  </span>
                </RouterLink>
              </li>
            </ul>
          </div>
        </div>
      </template>
    </div>
  </SettingsSection>
</template>

<style scoped>
.r-health__intro,
.r-health__hint {
  margin: 0 0 12px;
  color: var(--r-color-fg-secondary);
}
.r-health__loading {
  display: grid;
  place-items: center;
  padding: 40px 0;
}
.r-health__summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  align-items: center;
  margin-bottom: 12px;
}
.r-health__warn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--r-color-warning);
  text-decoration: none;
}
.r-health__check {
  border-top: 1px solid var(--r-color-border);
}
.r-health__row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 52px;
  padding: 8px 4px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.r-health__row:disabled {
  cursor: default;
}
.r-health__title {
  flex: 1;
  font-weight: 600;
}
.r-health__ic--bad {
  color: var(--r-color-warning);
}
.r-health__ic--ok {
  color: var(--r-color-success);
}
.r-health__count {
  min-width: 28px;
  padding: 2px 8px;
  border-radius: 99px;
  text-align: center;
  font-weight: 700;
  background: color-mix(in srgb, var(--r-color-warning) 22%, transparent);
}
.r-health__count--ok {
  background: color-mix(in srgb, var(--r-color-success) 22%, transparent);
}
.r-health__body {
  padding: 4px 4px 16px 36px;
}
.r-health__bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.r-health__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.r-health__list li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.r-health__game {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 4px;
  border-radius: 8px;
  color: inherit;
  text-decoration: none;
}
.r-health__game:hover {
  background: var(--r-color-surface-hover);
}
.r-health__game img,
.r-health__nocover {
  width: 30px;
  height: 40px;
  object-fit: cover;
  border-radius: 4px;
  flex: none;
  background: var(--r-color-surface);
}
.r-health__gtext {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.r-health__gname {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-health__muted {
  font-size: 12px;
  color: var(--r-color-fg-secondary);
}
html[data-bp~="sm-and-down"] .r-health__body {
  padding-left: 4px;
}
</style>
