import { describe, expect, it } from "vitest";
import { isCacheableApiResponse, routeFor } from "./swPolicy";

const ORIGIN = "https://romking.example";
const route = (path: string, mode = "cors", method = "GET") =>
  routeFor(new URL(path, ORIGIN), mode, method, ORIGIN);

describe("routeFor", () => {
  it("leaves writes and other sites alone", () => {
    expect(route("/api/roms/1", "cors", "POST")).toBeNull();
    expect(
      routeFor(new URL("https://igdb.example/x.png"), "cors", "GET", ORIGIN),
    ).toBeNull();
  });

  it("never answers for streams, sockets or the healthcheck", () => {
    for (const path of [
      "/streaming/1/",
      "/stream/abc",
      "/ws/socket.io/?EIO=4",
      "/netplay/x",
      "/api/heartbeat/live",
      "/api/game-gifts",
      "/api/game-gifts/recipients/12",
      "/api/roms/12/cheat-codes",
      "/api/roms/12/cheat-catalog",
      "/api/streaming/sessions",
      "/api/tasks/status",
      "/api/auth/refresh",
      "/api/login",
      "/library/roms/nes/x.nes",
    ]) {
      expect(route(path), path).toBeNull();
    }
  });

  it("serves game files and firmware from a download", () => {
    expect(route("/api/roms/12/content/Game.zip?file_ids=3")).toBe("game-file");
    expect(route("/api/firmware/4/content/bios.bin")).toBe("game-file");
  });

  it("treats other API reads as answers to keep", () => {
    expect(route("/api/roms/12")).toBe("api");
    expect(route("/api/heartbeat")).toBe("api");
    expect(route("/api/saves/9/content/game.srm")).toBe("api");
  });

  it("keeps page loads and hashed bundles apart from the emulator", () => {
    expect(route("/rom/12", "navigate")).toBe("navigate");
    expect(route("/assets/index-Bc9xY2_a.js")).toBe("hashed-asset");
    expect(route("/assets/emulatorjs/data/loader.js")).toBe("downloaded-only");
    expect(route("/assets/romm/resources/roms/1/cover/big.png")).toBe(
      "downloaded-only",
    );
    expect(route("/assets/logos/boot.svg")).toBe("downloaded-only");
    expect(route("/assets/logo.png")).toBeNull();
  });
});

describe("isCacheableApiResponse", () => {
  const MB = 1024 * 1024;

  it("keeps small JSON answers only", () => {
    expect(
      isCacheableApiResponse(200, "application/json", "120", "/api/roms/1"),
    ).toBe(true);
    expect(
      isCacheableApiResponse(404, "application/json", "12", "/api/roms/1"),
    ).toBe(false);
    expect(isCacheableApiResponse(200, "text/html", "12", "/api/x")).toBe(
      false,
    );
    expect(
      isCacheableApiResponse(
        200,
        "application/json",
        String(5 * MB),
        "/api/roms",
      ),
    ).toBe(false);
  });

  it("keeps save and state files up to a big state's size", () => {
    const path = "/api/saves/3/content/game.srm";
    expect(
      isCacheableApiResponse(200, "application/octet-stream", "2048", path),
    ).toBe(true);
    expect(
      isCacheableApiResponse(
        200,
        "application/octet-stream",
        String(97 * MB),
        "/api/states/3/content/game.state",
      ),
    ).toBe(false);
  });
});
