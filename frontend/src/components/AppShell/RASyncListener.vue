<script setup lang="ts">
// RASyncListener (rommking): when a RetroAchievements progress sync finishes
// (after a stream ends, or the nightly job), reload the signed-in user so
// every page, game cards and the game page included, shows the new unlocks
// without a reload. Renders nothing.
import { useSocketEvent } from "@/composables/useSocketEvent";
import storeAuth from "@/stores/auth";

const auth = storeAuth();
useSocketEvent<{ ok: boolean }>(
  "ra:synced",
  ({ ok }) => {
    if (ok && auth.user?.ra_username) void auth.fetchCurrentUser();
  },
  // The signed-in shell owns the socket connection; this only listens.
  { connect: false },
);
</script>

<template>
  <span hidden />
</template>
