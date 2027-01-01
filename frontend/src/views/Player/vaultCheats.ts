import { playerCheatList } from "@/components/GameDetails/cheatHelp";
import cheatCodes from "@/services/api/cheatCodes";

// Optional cheats must not keep the player waiting on a slow API.
const VAULT_PRELOAD_TIMEOUT_MS = 3000;

export async function vaultCheatsForPlayer(
  romId: number | undefined,
): Promise<[string, string][]> {
  if (!romId) return [];
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<[string, string][]>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve([]);
      }, VAULT_PRELOAD_TIMEOUT_MS);
    });
    const cheats = cheatCodes
      .list(romId, controller.signal)
      .then(({ data }) => playerCheatList(data));
    return await Promise.race([cheats, deadline]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
