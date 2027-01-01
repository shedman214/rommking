import { describe, expect, it } from "vitest";
import type { GameGift } from "@/services/api/gameGifts";
import { giftActions } from "@/utils/gameGifts";

const gift: GameGift = {
  id: 1,
  rom_id: 5,
  name: "Game",
  sender_id: 2,
  sender_name: "Sender",
  recipient_id: 3,
  recipient_name: "Recipient",
  message: "Try this",
  status: "pending",
  created_at: "2027-01-01T00:00:00Z",
};

describe("giftActions", () => {
  it("only lets the recipient change status", () => {
    expect(giftActions(gift, 2)).toEqual([]);
    expect(giftActions(gift, undefined)).toEqual([]);
    expect(giftActions(gift, 3)).toEqual(["accepted", "declined"]);
  });
  it("offers the next valid status and no changes for terminal gifts", () => {
    expect(giftActions({ ...gift, status: "accepted" }, 3)).toEqual([
      "playing",
      "completed",
    ]);
    expect(giftActions({ ...gift, status: "playing" }, 3)).toEqual([
      "completed",
    ]);
    expect(giftActions({ ...gift, status: "completed" }, 3)).toEqual([]);
    expect(giftActions({ ...gift, status: "declined" }, 3)).toEqual([]);
  });
});
