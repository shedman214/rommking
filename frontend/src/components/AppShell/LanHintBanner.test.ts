import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LanHintBanner from "./LanHintBanner.vue";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/services/api", () => ({ default: { get } }));

describe("LanHintBanner", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    get.mockReset();
    localStorage.clear();
  });

  it("offers the LAN address to a browser on the home network", async () => {
    get.mockResolvedValue({
      data: { lan_url: "https://romking-lan.example:8443", at_home: true },
    });
    const wrapper = mount(LanHintBanner);
    await flushPromises();
    expect(wrapper.find(".r-lan-hint").exists()).toBe(true);
  });

  it("stays hidden away from home, and after Not now", async () => {
    get.mockResolvedValue({
      data: { lan_url: "https://romking-lan.example:8443", at_home: false },
    });
    const away = mount(LanHintBanner);
    await flushPromises();
    expect(away.find(".r-lan-hint").exists()).toBe(false);

    get.mockResolvedValue({
      data: { lan_url: "https://romking-lan.example:8443", at_home: true },
    });
    const home = mount(LanHintBanner);
    await flushPromises();
    const notNow = home.findAll("button").find((b) => b.text() === "Not now");
    await notNow!.trigger("click");
    expect(home.find(".r-lan-hint").exists()).toBe(false);

    const again = mount(LanHintBanner);
    await flushPromises();
    expect(again.find(".r-lan-hint").exists()).toBe(false);
  });
});
