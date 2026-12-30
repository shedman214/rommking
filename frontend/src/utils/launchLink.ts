// rommking: one-step game launch links for bookmarks, QR codes and NFC tags.

/** The address that opens RomKing and starts this game. */
export function launchLink(romId: number, origin = window.location.origin) {
  return `${origin}/launch/${romId}`;
}

type NdefWriter = {
  write(message: {
    records: { recordType: string; data: string }[];
  }): Promise<void>;
};
type NdefWindow = Window & { NDEFReader?: new () => NdefWriter };

/** Web NFC writing exists only in Chrome on Android. */
export function canWriteNfc(win: Window = window): boolean {
  return typeof (win as NdefWindow).NDEFReader === "function";
}

/** Writes `url` to the next NFC tag held to the phone. */
export async function writeNfcTag(url: string, win: Window = window) {
  const Reader = (win as NdefWindow).NDEFReader;
  if (!Reader) throw new Error("Web NFC is not available");
  await new Reader().write({ records: [{ recordType: "url", data: url }] });
}
