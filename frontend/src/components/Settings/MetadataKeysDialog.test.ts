import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/services/api";
import MetadataKeysDialog from "./MetadataKeysDialog.vue";

vi.mock("@/services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));

const RDialog = {
  props: { modelValue: { type: Boolean, default: false } },
  template: `<div v-if="modelValue"><slot name="content" /><slot name="footer" /></div>`,
};
const RTextField = {
  props: {
    modelValue: { type: String, default: "" },
    name: String,
    placeholder: String,
  },
  emits: ["update:modelValue"],
  template: `<input :name="name" :value="modelValue" :placeholder="placeholder" @input="$emit('update:modelValue', $event.target.value)" />`,
};
const RButton = {
  props: { disabled: Boolean },
  emits: ["click"],
  template: `<button class="save" :disabled="disabled" @click="$emit('click')"><slot /></button>`,
};

function mountDialog() {
  return mount(MetadataKeysDialog, {
    props: { modelValue: true, source: "ss", name: "ScreenScraper" },
    global: { stubs: { RDialog, RTextField, RButton } },
  });
}

describe("MetadataKeysDialog", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue({
      data: [
        {
          source: "ss",
          fields: [
            {
              key: "SCREENSCRAPER_USER",
              secret: false,
              set: true,
              source: "env",
              value: "me",
            },
            {
              key: "SCREENSCRAPER_PASSWORD",
              secret: true,
              set: true,
              source: "saved",
              value: null,
            },
            {
              key: "SCREENSCRAPER_DEV_ID",
              secret: true,
              set: false,
              source: null,
              value: null,
            },
            {
              key: "SCREENSCRAPER_DEV_PASSWORD",
              secret: true,
              set: false,
              source: null,
              value: null,
            },
          ],
        },
      ],
    });
    vi.mocked(api.put).mockResolvedValue({ data: {} });
  });

  it("shows where each value comes from without revealing secrets", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    const text = wrapper.text();
    expect(text).toContain("From container settings");
    expect(text).toContain("Saved here");
    expect(text).toContain("Not set");
    expect(
      (wrapper.find("[name=SCREENSCRAPER_USER]").element as HTMLInputElement)
        .value,
    ).toBe("me");
    expect(
      wrapper.find("[name=SCREENSCRAPER_PASSWORD]").attributes("placeholder"),
    ).toBe("Leave empty to keep the current one");
  });

  it("sends only what changed, and empty secret boxes keep the saved value", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    expect(wrapper.find("button.save").attributes("disabled")).toBeDefined();
    await wrapper.find("[name=SCREENSCRAPER_DEV_ID]").setValue(" dev ");
    await wrapper.find("button.save").trigger("click");
    await flushPromises();
    expect(api.put).toHaveBeenCalledWith("/rommking/metadata-credentials/ss", {
      values: { SCREENSCRAPER_DEV_ID: "dev" },
    });
    expect(wrapper.emitted("saved")?.[0]).toEqual(["ss"]);
  });

  it("removes a saved value on request", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    await wrapper.find(".r-mkeys__remove").trigger("click");
    expect(wrapper.text()).toContain("Will be removed");
    await wrapper.find("button.save").trigger("click");
    await flushPromises();
    expect(api.put).toHaveBeenCalledWith("/rommking/metadata-credentials/ss", {
      values: { SCREENSCRAPER_PASSWORD: null },
    });
  });
});
