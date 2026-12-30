import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import ThemeScheduleSettings from "./ThemeScheduleSettings.vue";

vi.mock("vue-i18n");
vi.mock("@/lib", () => ({
  RSelect: {
    props: ["modelValue", "items", "label"],
    emits: ["update:modelValue"],
    template:
      "<select :aria-label='label' :value='modelValue' @change='$emit(\"update:modelValue\", $event.target.value)'><option v-for='item in items' :key='item' :value='item'>{{ item }}</option></select>",
  },
}));

describe("ThemeScheduleSettings", () => {
  it("allows selecting times but excludes the other boundary", async () => {
    const wrapper = mount(ThemeScheduleSettings, {
      props: { day: "07:00", night: "19:00" },
    });
    const day = wrapper.get('select[aria-label="settings.theme-day-start"]');
    const night = wrapper.get(
      'select[aria-label="settings.theme-night-start"]',
    );
    expect(day.find('option[value="19:00"]').exists()).toBe(false);
    expect(night.find('option[value="07:00"]').exists()).toBe(false);
    await day.setValue("08:30");
    await night.setValue("22:00");
    expect(wrapper.emitted("update:day")).toEqual([["08:30"]]);
    expect(wrapper.emitted("update:night")).toEqual([["22:00"]]);
    wrapper.unmount();
  });
});
