/* eslint-disable vue/one-component-per-file */
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import WidgetBar from "./WidgetBar.vue";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (k: string) => k }) }));

vi.mock("@/composables/useVisiblePoll", () => ({
  useVisiblePoll: () => ({ pause: vi.fn(), resume: vi.fn() }),
}));

vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({
    libraryStatsMode: ref("compact"),
    widgetOrder: ref("a,b"),
    widgetPlayingNow: ref(false),
    widgetA: ref(true),
    widgetB: ref(true),
  }),
}));

vi.mock("@/stores/activity", () => ({
  default: () => ({ activeCount: 0, initSocket: vi.fn(), fetchAll: vi.fn() }),
}));

vi.mock("./widgets", () => {
  const card = (name: string) =>
    defineComponent({ name, render: () => h("div", { class: "card" }) });
  return {
    WIDGETS: [
      { id: "a", enabledKey: "widgetA", component: card("A") },
      { id: "b", enabledKey: "widgetB", component: card("B") },
    ],
    parseWidgetOrder: (v: string) => v.split(","),
  };
});

vi.mock("@/lib", () => ({
  RButton: defineComponent({
    emits: ["click"],
    setup(_, { emit, attrs }) {
      return () => h("button", { ...attrs, onClick: () => emit("click") });
    },
  }),
}));

type Exposed = { updateScroll: () => void };

function setGeometry(el: HTMLElement, client: number, left: number) {
  Object.defineProperty(el, "clientWidth", {
    value: client,
    configurable: true,
  });
  Object.defineProperty(el, "scrollWidth", { value: 1500, configurable: true });
  el.scrollLeft = left;
}

describe("WidgetBar scrolling", () => {
  it("shows arrows only on the side with more widgets and scrolls the rail", async () => {
    const wrapper = mount(WidgetBar);
    const rail = wrapper.get('[data-test="widget-bar"]').element as HTMLElement;
    rail.scrollBy = vi.fn();

    setGeometry(rail, 500, 0);
    (wrapper.vm as unknown as Exposed).updateScroll();
    await nextTick();
    expect(wrapper.find('[data-test="widget-bar-left"]').exists()).toBe(false);
    await wrapper.get('[data-test="widget-bar-right"]').trigger("click");
    expect(rail.scrollBy).toHaveBeenCalledWith({
      left: 400,
      behavior: "smooth",
    });

    setGeometry(rail, 500, 1000);
    (wrapper.vm as unknown as Exposed).updateScroll();
    await nextTick();
    expect(wrapper.find('[data-test="widget-bar-right"]').exists()).toBe(
      false,
    );
    expect(wrapper.find('[data-test="widget-bar-left"]').exists()).toBe(true);
  });

  it("shows no arrows when every widget fits", async () => {
    const wrapper = mount(WidgetBar);
    const rail = wrapper.get('[data-test="widget-bar"]').element as HTMLElement;
    setGeometry(rail, 1500, 0);
    (wrapper.vm as unknown as Exposed).updateScroll();
    await nextTick();
    expect(wrapper.findAll("button")).toHaveLength(0);
    expect(wrapper.findAll(".card")).toHaveLength(2);
  });
});
