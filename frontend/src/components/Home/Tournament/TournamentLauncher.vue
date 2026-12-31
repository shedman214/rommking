<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { RButton } from "@/lib";
import TournamentDialog from "./TournamentDialog.vue";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const open = ref(false);
</script>

<template>
  <RButton prepend-icon="mdi-tournament" variant="text" @click="open = true">
    {{ t("home.tournament-title") }}
  </RButton>
  <TournamentDialog v-if="open" v-model="open" />
</template>
