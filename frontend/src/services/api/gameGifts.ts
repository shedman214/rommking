import type {
  GameGiftSchema,
  GameGiftUpdate,
  GiftRecipientSchema,
} from "@/__generated__";
import api, { isOfflineAnswer } from "@/services/api";

export type GameGift = GameGiftSchema;
export type GiftAction = GameGiftUpdate["status"];
export type GiftRecipient = GiftRecipientSchema;

export async function giftRecipients(romId: number): Promise<GiftRecipient[]> {
  const response = await api.get<GiftRecipient[]>(
    `/game-gifts/recipients/${romId}`,
  );
  if (isOfflineAnswer(response.headers)) throw new Error("Offline");
  return response.data;
}

export async function listGifts(): Promise<GameGift[]> {
  const response = await api.get<GameGift[]>("/game-gifts");
  if (isOfflineAnswer(response.headers)) throw new Error("Offline");
  return response.data;
}

export async function sendGift(
  romId: number,
  recipientId: number,
  message: string,
): Promise<void> {
  await api.post("/game-gifts", {
    rom_id: romId,
    recipient_id: recipientId,
    message,
  });
}

export async function updateGift(
  id: number,
  status: GiftAction,
): Promise<void> {
  await api.patch(`/game-gifts/${id}`, { status });
}
