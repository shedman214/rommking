import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setStorageUser } from "@/composables/useUserLocalStorage";
import TournamentDialog from "./TournamentDialog.vue";

vi.mock("vue-i18n");

function mountDialog() {
  return mount(TournamentDialog, {
    props: { modelValue: true },
    global: {
      stubs: {
        RDialog: { template: "<div><slot name='content' /></div>" },
        RTextField: true,
        RSelect: true,
        RIcon: true,
        RButton: { template: "<button><slot /></button>" },
      },
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  setStorageUser(42);
});

afterEach(() => setStorageUser(null));

describe("TournamentDialog", () => {
  it("creates a bracket, records a champion and restores it on reopening", async () => {
    const wrapper = mountDialog();
    const fields = wrapper.findAllComponents({ name: "RTextField" });
    await fields[0]!.vm.$emit("update:modelValue", "Street Fighter night");
    await fields[1]!.vm.$emit("update:modelValue", "Alex\nSam");
    await wrapper.find("button").trigger("click");
    await flushPromises();

    expect(wrapper.text()).toContain("Alex");
    expect(wrapper.text()).toContain("Sam");
    const scores = wrapper.findAllComponents({ name: "RTextField" });
    await scores[0]!.vm.$emit("update:modelValue", "3");
    await scores[1]!.vm.$emit("update:modelValue", "1");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "common.save")!
      .trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("home.tournament-champion");
    wrapper.unmount();

    const restored = mountDialog();
    await flushPromises();
    expect(restored.text()).toContain("home.tournament-champion");
    await restored
      .findAll("button")
      .find((button) => button.text() === "home.tournament-undo")!
      .trigger("click");
    await flushPromises();
    expect(restored.text()).not.toContain("home.tournament-champion");
    restored.unmount();
  });
});
