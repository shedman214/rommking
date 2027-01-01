import type { GameGift, GiftAction } from "@/services/api/gameGifts";

export function giftActions(
  gift: GameGift,
  userId: number | undefined,
): GiftAction[] {
  if (gift.recipient_id !== userId) return [];
  if (gift.status === "pending") return ["accepted", "declined"];
  if (gift.status === "accepted") return ["playing", "completed"];
  if (gift.status === "playing") return ["completed"];
  return [];
}
