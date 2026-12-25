import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { toCoreState } from "./retroarchState";

function block(id: string, data: Uint8Array): Uint8Array {
  const padded = (data.length + 7) & ~7;
  const out = new Uint8Array(8 + padded);
  out.set(new TextEncoder().encode(id), 0);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

function rastate(mem: Uint8Array): Uint8Array {
  const parts = [
    new Uint8Array([...new TextEncoder().encode("RASTATE"), 1]),
    block("MEM ", mem),
    block("ACHV", new Uint8Array([1, 2, 3])),
    block("END ", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function rzip(data: Uint8Array, chunk = 16): Uint8Array {
  const pieces: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += chunk) {
    const z = deflateSync(data.subarray(i, i + chunk));
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, z.length, true);
    pieces.push(len, new Uint8Array(z));
  }
  const header = new Uint8Array(20);
  header.set(new TextEncoder().encode("#RZIPv\x01#"), 0);
  const view = new DataView(header.buffer);
  view.setUint32(8, chunk, true);
  view.setBigUint64(12, BigInt(data.length), true);
  const out = new Uint8Array(
    header.length + pieces.reduce((n, p) => n + p.length, 0),
  );
  out.set(header, 0);
  let at = header.length;
  for (const p of pieces) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const core = Uint8Array.from({ length: 45 }, (_, i) => (i * 7) % 256);

describe("toCoreState", () => {
  it("unwraps a compressed RetroArch state to the core's own bytes", async () => {
    expect(await toCoreState(rzip(rastate(core)))).toEqual(core);
  });

  it("unwraps an uncompressed RetroArch state", async () => {
    expect(await toCoreState(rastate(core))).toEqual(core);
  });

  it("passes a plain core state through untouched", async () => {
    expect(await toCoreState(core)).toBe(core);
  });
});
