<script setup lang="ts">
// GuideGate (rommking): keeps a new user on the Guide page until they confirm
// they read it (see useGuideGate). Renders nothing itself; the Guide page
// shows the confirmation bar.
import { watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGuideGate } from "@/composables/useGuideGate";
import { isAuthExemptRoute, ROUTES } from "@/plugins/routeNames";

const route = useRoute();
const router = useRouter();
const { mustReadGuide } = useGuideGate();

watch(
  () => [mustReadGuide.value, route.name] as const,
  ([must, name]) => {
    if (!must || !name) return;
    const routeName = String(name);
    if (routeName === ROUTES.GUIDE || isAuthExemptRoute(routeName)) return;
    void router.replace({ name: ROUTES.GUIDE, query: { welcome: "1" } });
  },
  { immediate: true },
);
</script>

<template>
  <span hidden />
</template>
