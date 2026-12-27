import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import BezelPicker from "./BezelPicker.vue";

const { options, pick } = vi.hoisted(() => ({
  options: { value: [] as { key: string; label: string; url: string }[] },
  pick: { value: "" },
}));

vi.mock("vue-i18n");
vi.mock("@/composables/useGameBezels", () => ({
  BEZEL_OFF: "off",
  useGameBezels: () => ({ options: ref(options.value), pick }),
}));

function pointer(type: string, pointerType: string, x = 10, y = 10) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerType, clientX: x, clientY: y });
  return e;
}

function tileAt(w: ReturnType<typeof mount>, i: number) {
  const tile = w.findAll(".r-bezel-picker__tile")[i];
  if (!tile) throw new Error(`no tile ${i}`);
  return tile;
}

const preview = () => document.body.querySelector(".r-bezel-preview");

describe("BezelPicker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    options.value = [
      { key: "a", label: "Arcade cabinet", url: "/a.png" },
      { key: "b", label: "Living room", url: "/b.png" },
    ];
    pick.value = "";
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("shows a bigger preview after hovering a border with the mouse", async () => {
    const w = mount(BezelPicker, {
      props: { romId: 1 },
      attachTo: document.body,
    });
    const tile = tileAt(w, 1).element;
    tile.dispatchEvent(pointer("pointerenter", "mouse"));
    await w.vm.$nextTick();
    expect(preview()).toBeNull();
    vi.advanceTimersByTime(300);
    await w.vm.$nextTick();
    expect(preview()?.querySelector("img")?.getAttribute("src")).toBe("/b.png");
    expect(preview()?.textContent).toContain("Living room");
    tile.dispatchEvent(pointer("pointerleave", "mouse"));
    await w.vm.$nextTick();
    expect(preview()).toBeNull();
    w.unmount();
  });

  it("press and hold on touch previews without picking the border", async () => {
    const w = mount(BezelPicker, {
      props: { romId: 1 },
      attachTo: document.body,
    });
    const tile = tileAt(w, 0);
    tile.element.dispatchEvent(pointer("pointerdown", "touch"));
    vi.advanceTimersByTime(500);
    await w.vm.$nextTick();
    expect(
      document.body.querySelector(".r-bezel-preview--touch"),
    ).not.toBeNull();
    tile.element.dispatchEvent(pointer("pointerup", "touch"));
    await tile.trigger("click");
    expect(preview()).toBeNull();
    expect(pick.value).toBe("");
    w.unmount();
  });

  it("a quick tap still picks the border", async () => {
    const w = mount(BezelPicker, {
      props: { romId: 1 },
      attachTo: document.body,
    });
    const tile = tileAt(w, 1);
    tile.element.dispatchEvent(pointer("pointerdown", "touch"));
    vi.advanceTimersByTime(100);
    tile.element.dispatchEvent(pointer("pointerup", "touch"));
    await tile.trigger("click");
    expect(preview()).toBeNull();
    expect(pick.value).toBe("b");
    w.unmount();
  });

  it("dragging the finger (scrolling) cancels the hold", async () => {
    const w = mount(BezelPicker, {
      props: { romId: 1 },
      attachTo: document.body,
    });
    const tile = tileAt(w, 0).element;
    tile.dispatchEvent(pointer("pointerdown", "touch", 10, 10));
    tile.dispatchEvent(pointer("pointermove", "touch", 10, 40));
    vi.advanceTimersByTime(600);
    await w.vm.$nextTick();
    expect(preview()).toBeNull();
    w.unmount();
  });
});
