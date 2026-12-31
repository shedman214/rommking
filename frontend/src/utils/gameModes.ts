import type { Composer } from "vue-i18n";

export function gameModeLabel(value: string, t: Composer["t"]): string {
  switch (value.toLowerCase()) {
    case "co-operative":
      return t("rom.game-mode-co-operative");
    case "multiplayer":
      return t("rom.game-mode-multiplayer");
    case "single player":
      return t("rom.game-mode-single-player");
    case "split screen":
      return t("rom.game-mode-split-screen");
    default:
      return value;
  }
}
