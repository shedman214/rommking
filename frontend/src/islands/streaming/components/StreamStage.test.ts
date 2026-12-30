import { mount } from "@vue/test-utils";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import StreamStage from "./StreamStage.vue";

function mountStage(src: string) {
  return mount(StreamStage, {
    props: { src, frameTitle: "Stream" },
    global: { stubs: { teleport: true } },
  });
}

describe("StreamStage", () => {
  let allow: string[] = [];
  let sandbox: string[] = [];
  beforeAll(() => {
    const frame = mountStage("http://box:3010/room").find("iframe");
    allow = (frame.attributes("allow") ?? "").split(";").map((d) => d.trim());
    sandbox = (frame.attributes("sandbox") ?? "").split(/\s+/);
  });

  it("renders a container URL the broker answered with", () => {
    const wrapper = mountStage("http://192.168.1.10:3000/streaming/room/abc");
    expect(wrapper.find("iframe").attributes("src")).toBe(
      "http://192.168.1.10:3000/streaming/room/abc",
    );
  });

  it.each(["javascript:alert(1)", "data:text/html,x"])(
    "refuses to render %s",
    (src) => {
      expect(mountStage(src).find("iframe").exists()).toBe(false);
    },
  );

  it("does not let the container steer the tab it sits in", () => {
    expect(sandbox.join(" ")).not.toContain("allow-top-navigation");
  });

  it.each([
    "gamepad",
    "fullscreen",
    "autoplay",
    "camera",
    "microphone",
    "clipboard-write",
  ])("delegates %s to the container", (feature) => {
    expect(allow).toContain(`${feature} *`);
  });

  // An opaque origin gets no media permission, so the room's webcam and mic
  // need the container to keep its own origin.
  it.each(["allow-scripts", "allow-same-origin"])(
    "keeps %s so the room can run and ask for media",
    (flag) => {
      expect(sandbox).toContain(flag);
    },
  );
});

describe("StreamStage controls bar", () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }),
  );

  const barShown = (wrapper: ReturnType<typeof mountStage>) =>
    wrapper.get(".r-stage__bar").classes("r-stage__bar--visible");

  it("hides the bar once the stage has been left alone", async () => {
    const wrapper = mountStage("http://box:3010/room");
    expect(barShown(wrapper)).toBe(true);

    await vi.advanceTimersByTimeAsync(2499);
    expect(barShown(wrapper)).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(barShown(wrapper)).toBe(false);
  });

  it("gives touch screens a handle that brings the bar back", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      const wrapper = mountStage("http://box:3010/room");
      expect(wrapper.find(".r-stage__handle").exists()).toBe(false);

      // A finger needs longer to reach the bar than a mouse does.
      await vi.advanceTimersByTimeAsync(2500);
      expect(barShown(wrapper)).toBe(true);
      await vi.advanceTimersByTimeAsync(3500);
      expect(barShown(wrapper)).toBe(false);

      await wrapper.get(".r-stage__handle").trigger("click");
      expect(barShown(wrapper)).toBe(true);
      expect(wrapper.find(".r-stage__handle").exists()).toBe(false);
    } finally {
      window.matchMedia = original;
    }
  });

  it("shows no handle for a mouse", async () => {
    const wrapper = mountStage("http://box:3010/room");
    await vi.advanceTimersByTimeAsync(2500);
    expect(barShown(wrapper)).toBe(false);
    expect(wrapper.find(".r-stage__handle").exists()).toBe(false);
  });

  it("restarts the wait when the pointer reaches the top edge", async () => {
    const wrapper = mountStage("http://box:3010/room");
    await vi.advanceTimersByTimeAsync(2000);

    await wrapper.trigger("mousemove", { clientY: 2 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(barShown(wrapper)).toBe(true);

    await vi.advanceTimersByTimeAsync(500);
    expect(barShown(wrapper)).toBe(false);
  });

  it("drops a pending hide when it unmounts", () => {
    const wrapper = mountStage("http://box:3010/room");

    wrapper.unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("StreamStage double Esc", () => {
  const esc = (init: KeyboardEventInit = {}) =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ...init }),
    );

  it("asks to exit on two quick Esc presses, not on one", () => {
    vi.useFakeTimers();
    const wrapper = mountStage("http://box:3010/room");
    esc();
    expect(wrapper.emitted("exitRequest")).toBeUndefined();
    vi.advanceTimersByTime(300);
    esc();
    expect(wrapper.emitted("exitRequest")).toHaveLength(1);
    wrapper.unmount();
    vi.useRealTimers();
  });

  it("ignores two Esc presses far apart, key repeats and an idle stage", () => {
    vi.useFakeTimers();
    const wrapper = mountStage("http://box:3010/room");
    esc();
    vi.advanceTimersByTime(2000);
    esc();
    esc({ repeat: true });
    expect(wrapper.emitted("exitRequest")).toBeUndefined();
    wrapper.unmount();

    const idle = mount(StreamStage, {
      props: {
        src: "http://box:3010/room",
        frameTitle: "Stream",
        active: false,
      },
      global: { stubs: { teleport: true } },
    });
    esc();
    esc();
    expect(idle.emitted("exitRequest")).toBeUndefined();
    idle.unmount();
    vi.useRealTimers();
  });

  it("opens the achievements panel when the room's trophy asks, and only then", () => {
    const wrapper = mount(StreamStage, {
      props: { src: "http://box:3010/room", frameTitle: "Stream" },
      global: { stubs: { teleport: true } },
      attachTo: document.body,
    });
    const room = (wrapper.find("iframe").element as HTMLIFrameElement)
      .contentWindow;
    const ask = (source: Window | null) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "rommking:achievements" },
          source,
        }),
      );
    ask(window);
    expect(wrapper.emitted("achievementsRequest")).toBeUndefined();
    ask(room);
    expect(wrapper.emitted("achievementsRequest")).toHaveLength(1);
    wrapper.unmount();
  });
  it("passes on achievement unlocks from the room, and only from it", () => {
    const wrapper = mount(StreamStage, {
      props: { src: "http://box:3010/room", frameTitle: "Stream" },
      global: { stubs: { teleport: true } },
      attachTo: document.body,
    });
    const room = (wrapper.find("iframe").element as HTMLIFrameElement)
      .contentWindow;
    const unlock = (source: Window | null) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "rommking:achievement-unlocked",
            id: 42,
            title: "First steps",
          },
          source,
        }),
      );
    unlock(window);
    expect(wrapper.emitted("achievementUnlocked")).toBeUndefined();
    unlock(room);
    expect(wrapper.emitted("achievementUnlocked")).toEqual([
      [{ id: 42, title: "First steps" }],
    ]);
    wrapper.unmount();
  });
  it("passes on pictures for Memories from the room, and only real images", () => {
    const wrapper = mount(StreamStage, {
      props: { src: "http://box:3010/room", frameTitle: "Stream" },
      global: { stubs: { teleport: true } },
      attachTo: document.body,
    });
    const room = (wrapper.find("iframe").element as HTMLIFrameElement)
      .contentWindow;
    const send = (source: Window | null, data: Record<string, unknown>) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "rommking:memory", ...data },
          source,
        }),
      );
    const png = new Blob(["x"], { type: "image/png" });
    send(window, { image: png, kind: "moment" });
    send(room, { image: "not a blob", kind: "moment" });
    send(room, { image: new Blob(["x"], { type: "text/html" }) });
    expect(wrapper.emitted("memoryCaptured")).toBeUndefined();
    send(room, { image: png, kind: "achievement", note: "Boss down" });
    send(room, { image: png, kind: "anything" });
    expect(wrapper.emitted("memoryCaptured")).toEqual([
      [{ image: png, kind: "achievement", note: "Boss down" }],
      [{ image: png, kind: "moment", note: "" }],
    ]);
    wrapper.unmount();
  });
});
