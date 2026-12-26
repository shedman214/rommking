<script setup lang="ts">
// rommking: create an empty collection straight from the Collections page,
// then open it. Before this, the only way in was a game's Manage
// collections dialog, which people didn't find.
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import VisibilitySwitch from "@/components/shared/VisibilitySwitch.vue";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RDialog, RForm, RTextField } from "@/lib";
import { ROUTES } from "@/plugins/router";
import collectionApi from "@/services/api/collection";
import storeCollections from "@/stores/collections";

const show = defineModel<boolean>({ required: true });

const { t } = useI18n();
const router = useRouter();
const snackbar = useSnackbar();
const { mdAndUp } = useBreakpoint();
const collectionsStore = storeCollections();

const name = ref("");
const description = ref("");
const isPublic = ref(false);
const submitting = ref(false);

watch(show, (open) => {
  if (!open) return;
  name.value = "";
  description.value = "";
  isPublic.value = false;
});

async function submit() {
  const trimmed = name.value.trim();
  if (!trimmed || submitting.value) return;
  if (collectionsStore.ownedCollections.some((c) => c.name === trimmed)) {
    snackbar.error(t("collection.name-exists"), { icon: "mdi-close-circle" });
    return;
  }
  submitting.value = true;
  try {
    const trimmedDescription = description.value.trim();
    const created = await collectionApi.createCollection({
      collection: {
        name: trimmed,
        ...(trimmedDescription ? { description: trimmedDescription } : {}),
        is_public: isPublic.value,
      },
    });
    collectionsStore.addCollection(created);
    snackbar.success(t("collection.created-add-games"), {
      icon: "mdi-check-bold",
    });
    show.value = false;
    void router.push({
      name: ROUTES.COLLECTION,
      params: { collection: created.id },
    });
  } catch (error: unknown) {
    const axiosErr = error as { response?: { data?: { detail?: string } } };
    snackbar.error(
      axiosErr.response?.data?.detail ?? t("collection.create-failed"),
      { icon: "mdi-close-circle" },
    );
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <RDialog
    v-model="show"
    icon="mdi-bookmark-plus-outline"
    :width="mdAndUp ? 480 : '95vw'"
    cancelable
    :cancel-disabled="submitting"
  >
    <template #header>
      <span>{{ t("collection.create-collection") }}</span>
    </template>

    <template #content>
      <RForm class="r-ncd__form" @submit="submit">
        <!-- eslint-disable vuejs-accessibility/no-autofocus -- autofocusing the first field on dialog open is intentional modal UX -->
        <RTextField
          v-model="name"
          :placeholder="t('collection.name-placeholder')"
          prefix-label="stacked"
          required
          autofocus
        >
          <template #prefix-label>
            {{ t("collection.name") }}
          </template>
        </RTextField>
        <!-- eslint-enable vuejs-accessibility/no-autofocus -->
        <RTextField
          v-model="description"
          :placeholder="t('collection.description')"
          prefix-label="stacked"
          multiline
          :rows="2"
          hide-details
        >
          <template #prefix-label>
            {{ t("collection.description") }}
          </template>
        </RTextField>
        <VisibilitySwitch v-model="isPublic" />
      </RForm>
    </template>

    <template #footer>
      <RButton
        variant="flat"
        color="primary"
        prepend-icon="mdi-bookmark-plus-outline"
        :disabled="!name.trim() || submitting"
        :loading="submitting"
        @click="submit"
      >
        {{ t("common.create") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-ncd__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
