// rommking: save states made by the streaming player (desktop RetroArch) come
// wrapped twice: RZIP compression around a RASTATE container whose "MEM "
// block is the core's own state. The in-browser player hands the bytes
// straight to the core, which only understands that inner block, so loading
// one of those states silently did nothing. Unwrap them first; anything else
// passes through untouched.

const RZIP_MAGIC = "#RZIPv";
const RZIP_HEADER = 20; // magic (8) + chunk size (u32) + total size (u64)
const RASTATE_MAGIC = "RASTATE";

function startsWith(bytes: Uint8Array, magic: string): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic.charCodeAt(i)) return false;
  }
  return true;
}

async function inflate(chunk: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(chunk)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unrzip(bytes: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const total = Number(view.getBigUint64(12, true));
  const out = new Uint8Array(total);
  let read = RZIP_HEADER;
  let written = 0;
  while (read + 4 <= bytes.length && written < total) {
    const size = view.getUint32(read, true);
    read += 4;
    const part = await inflate(bytes.subarray(read, read + size));
    out.set(part.subarray(0, total - written), written);
    written += part.length;
    read += size;
  }
  return out.subarray(0, Math.min(written, total));
}

function memBlock(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8; // "RASTATE" + version byte
  while (at + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4));
    const size = view.getUint32(at + 4, true);
    if (id === "MEM ") return bytes.slice(at + 8, at + 8 + size);
    if (id === "END ") return null;
    at += 8 + ((size + 7) & ~7);
  }
  return null;
}

/** The core state inside a RetroArch save state, or `bytes` when it isn't one. */
export async function toCoreState(bytes: Uint8Array): Promise<Uint8Array> {
  let state = bytes;
  if (startsWith(state, RZIP_MAGIC)) state = await unrzip(state);
  if (startsWith(state, RASTATE_MAGIC)) return memBlock(state) ?? state;
  return state;
}
