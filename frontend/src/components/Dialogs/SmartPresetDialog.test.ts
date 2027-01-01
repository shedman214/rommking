import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SmartPresetDialog from "./SmartPresetDialog.vue";

const { getSmartCollections, fetchPlatforms, copy } = vi.hoisted(() => ({
  getSmartCollections: vi.fn(),
  fetchPlatforms: vi.fn(),
  copy: vi.fn(),
}));
vi.mock("vue-i18n");
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/plugins/router", () => ({
  ROUTES: { SMART_COLLECTION: "smart-collection" },
}));
vi.mock("@/services/api/collection", () => ({
  default: { getSmartCollections, createSmartCollection: vi.fn() },
}));
vi.mock("@/stores/platforms", () => ({
  default: () => ({ fetchPlatforms }),
}));
vi.mock("@/stores/auth", () => ({
  default: () => ({ user: { id: 1 }, scopes: ["collections.write"] }),
}));
vi.mock("@/stores/collections", () => ({
  default: () => ({ addSmartCollection: vi.fn() }),
}));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/composables/useClipboard", () => ({
  useClipboard: () => ({ isSupported: true, copy }),
}));

const platforms = [
  { id: 7, fs_slug: "nes", display_name: "Nintendo Entertainment System" },
];
const collection = {
  id: 4,
  name: "NES platformers",
  user_id: 1,
  is_public: false,
  filter_criteria: {
    platform_ids: [7],
    genres: ["Platform"],
    genres_logic: "all",
    last_played: true,
  },
};

function render() {
  return mount(SmartPresetDialog, {
    props: { modelValue: false },
    global: {
      stubs: {
        RIcon: true,
        RChip: { template: "<span class='chip'><slot /></span>" },
        RButton: { template: "<button class='btn'><slot /></button>" },
        RSelect: {
          props: ["modelValue", "items"],
          emits: ["update:modelValue"],
          template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)"><option value=""></option><option v-for="i in items" :key="i.value" :value="i.value">{{ i.title }}</option></select>`,
        },
        RTextField: {
          props: ["modelValue", "label"],
          emits: ["update:modelValue"],
          template: `<textarea :aria-label="label" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`,
        },
        RDialog: {
          props: ["modelValue"],
          template: `<div v-if="modelValue"><slot name="header" /><slot name="content" /><slot name="footer" /></div>`,
        },
      },
    },
  });
}

// The dialog loads its data when it opens, as in the app.
async function open() {
  const wrapper = render();
  await wrapper.setProps({ modelValue: true });
  await flushPromises();
  return wrapper;
}

function button(wrapper: ReturnType<typeof render>, label: string) {
  const found = wrapper.findAll("button").find((b) => b.text() === label);
  if (!found) throw new Error(`no button ${label}`);
  return found;
}

describe("SmartPresetDialog", () => {
  beforeEach(() => {
    copy.mockReset();
    copy.mockResolvedValue(true);
    getSmartCollections.mockResolvedValue({ data: [collection] });
    fetchPlatforms.mockResolvedValue(platforms);
  });

  it("copies an exported recipe to the clipboard", async () => {
    const wrapper = await open();
    await wrapper.get("select").setValue("4");
    await button(wrapper, "collection.preset-export").trigger("click");
    await flushPromises();
    const recipe = (
      wrapper.get('textarea[aria-label="collection.preset-json"]')
        .element as HTMLTextAreaElement
    ).value;
    expect(JSON.parse(recipe).rules.platform_slugs).toEqual(["nes"]);

    await button(wrapper, "collection.preset-copy").trigger("click");
    expect(copy).toHaveBeenCalledWith(recipe, {
      successMessage: expect.stringContaining("common.clipboard-copied"),
    });
  });

  it("shows a pasted recipe as readable rules, including unknown ones", async () => {
    const wrapper = await open();
    const recipe = JSON.stringify({
      format: "romking-smart-collection",
      version: 1,
      name: "Shared",
      rules: {
        platform_slugs: ["nes"],
        genres: ["Platform", "Action"],
        genres_logic: "all",
        last_played: false,
      },
    });
    await wrapper
      .get('textarea[aria-label="collection.preset-json"]')
      .setValue(recipe);
    await flushPromises();

    const rules = wrapper.get(".r-preset__rules");
    const chips = rules.findAll(".chip").map((c) => c.text());
    expect(chips).toContain("Nintendo Entertainment System");
    expect(chips).toEqual(expect.arrayContaining(["Platform", "Action"]));
    expect(rules.text()).toContain("all");
    // last_played has no label in the shared summary but is still listed.
    expect(rules.text()).toContain("collection.preset-rule-played");
    expect(chips).not.toContain("true");
    expect(chips).toContain("collection.preset-rule-no");
    expect(wrapper.find("pre").exists()).toBe(false);
  });

  it("disables Copy recipe until there is a recipe", async () => {
    const wrapper = await open();
    await button(wrapper, "collection.preset-copy").trigger("click");
    expect(copy).not.toHaveBeenCalled();
  });
});
