<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RButton } from "@/lib";
import storeAuth from "@/stores/auth";
import ChallengeDialog from "./ChallengeDialog.vue";

const { t } = useI18n();
const auth = storeAuth();
const open = ref(false);
const allowed = computed(() =>
  ["me.read", "me.write", "roms.read", "roms.user.read"].every((scope) =>
    auth.scopes.includes(scope),
  ),
);
</script>

<template>
  <RButton
    v-if="allowed"
    prepend-icon="mdi-trophy-outline"
    variant="text"
    @click="open = true"
  >
    {{ t("home.challenge-title") }}
  </RButton>
  <ChallengeDialog
    v-if="open && allowed"
    :key="auth.user?.id ?? 0"
    v-model="open"
  />
</template>
