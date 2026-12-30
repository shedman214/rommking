import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import storeCollectionAppearance from "@/stores/collectionAppearance";
import { DEFAULT_COLLECTION_APPEARANCE } from "@/utils/collectionAppearance";
import CollectionAppearanceDialog from "./CollectionAppearanceDialog.vue";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe("CollectionAppearanceDialog", () => {
  it("previews changes before saving and restores defaults", async () => {
    const store = storeCollectionAppearance();
    store.set("smart", 44, DEFAULT_COLLECTION_APPEARANCE);

    const wrapper = mount(CollectionAppearanceDialog, {
      props: {
        modelValue: true,
        kind: "smart",
        id: 44,
        covers: ["/cover.webp"],
      },
      global: {
        stubs: {
          RDialog: {
            template:
              '<div><slot name="header" /><slot name="content" /><slot name="footer" /></div>',
          },
          RButton: { template: "<button><slot /></button>" },
        },
      },
    });

    const button = (label: string) =>
      wrapper.findAll("button").find((item) => item.text() === label)!;

    await button("collection.appearance-folder").trigger("click");
    expect(wrapper.find(".coll-mosaic__folder").exists()).toBe(true);
    expect(store.get("smart", 44)).toEqual(DEFAULT_COLLECTION_APPEARANCE);

    await wrapper.get('[aria-label="rom.achievements"]').trigger("click");
    await button("common.save").trigger("click");
    expect(store.get("smart", 44)).toEqual({
      style: "folder",
      icon: "mdi-trophy-outline",
    });
    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);

    await button("settings.controller-layout-reset").trigger("click");
    await button("common.save").trigger("click");
    expect(store.get("smart", 44)).toEqual(DEFAULT_COLLECTION_APPEARANCE);
  });
});
