import api, { isOfflineAnswer } from "@/services/api";

export type GiftStatus = "pending" | "accepted" | "playing" | "completed" | "declined";
export type GiftAction = Exclude<GiftStatus, "pending">;
export type GiftRecipient = { id: number; username: string };
export type GameGift = {
  id: number;
  rom_id: number;
  name: string;
  sender_id: number;
  sender_name: string;
  recipient_id: number;
  recipient_name: string;
  message: string;
  status: GiftStatus;
  created_at: string;
};

export async function giftRecipients(romId: number): Promise<GiftRecipient[]> {
  const response = await api.get<GiftRecipient[]>(`/game-gifts/recipients/${romId}`);
  if (isOfflineAnswer(response.headers)) throw new Error("Offline");
  return response.data;
}

export async function listGifts(): Promise<GameGift[]> {
  const response = await api.get<GameGift[]>("/game-gifts");
  if (isOfflineAnswer(response.headers)) throw new Error("Offline");
  return response.data;
}

export async function sendGift(romId: number, recipientId: number, message: string): Promise<void> {
  await api.post("/game-gifts", { rom_id: romId, recipient_id: recipientId, message });
}

export async function updateGift(id: number, status: GiftAction): Promise<void> {
  await api.patch(`/game-gifts/${id}`, { status });
}
