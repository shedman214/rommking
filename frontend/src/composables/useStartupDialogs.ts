// useStartupDialogs (rommking): lets the popups that can open on their own
// when RomKing loads take turns instead of stacking on top of each other.
// Each reports when it is open, and the other waits until it has closed.
import { ref } from "vue";

const raWelcomeOpen = ref(false);
const releaseNotesOpen = ref(false);

export function useStartupDialogs() {
  return { raWelcomeOpen, releaseNotesOpen };
}
