// rommking: the signed-in player's Cheat Vault codes for a game, in the shape
// EmulatorJS reads from EJS_cheats. A failed lookup just means an empty list.
import { playerCheatList } from "@/components/GameDetails/cheatHelp";
import cheatCodes from "@/services/api/cheatCodes";

export async function vaultCheatsForPlayer(
  romId: number | undefined,
): Promise<[string, string][]> {
  if (!romId) return [];
  try {
    const { data } = await cheatCodes.list(romId);
    return playerCheatList(data);
  } catch {
    return [];
  }
}
