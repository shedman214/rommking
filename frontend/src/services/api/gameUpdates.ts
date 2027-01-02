import api, { isOfflineAnswer } from "@/services/api";

export type GameUpdate = {
  id: number;
  rom_id: number;
  version: string;
  title: string;
  notes: string[];
  released_on: string;
  created_at: string;
};

export type GameUpdateForm = {
  version: string;
  title: string;
  notes: string[];
  released_on: string;
};

export async function listGameUpdates(romId: number): Promise<GameUpdate[]> {
  const response = await api.get<GameUpdate[]>(`/game-updates/rom/${romId}`);
  if (isOfflineAnswer(response.headers)) throw new Error("Offline");
  return response.data;
}

export async function createGameUpdate(
  romId: number,
  form: GameUpdateForm,
): Promise<GameUpdate> {
  const response = await api.post<GameUpdate>("/game-updates", {
    rom_id: romId,
    ...form,
  });
  return response.data;
}

export async function editGameUpdate(
  id: number,
  form: GameUpdateForm,
): Promise<GameUpdate> {
  const response = await api.put<GameUpdate>(`/game-updates/${id}`, form);
  return response.data;
}

export async function deleteGameUpdate(id: number): Promise<void> {
  await api.delete(`/game-updates/${id}`);
}
