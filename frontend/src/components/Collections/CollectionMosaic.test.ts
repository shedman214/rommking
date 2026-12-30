import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import storeCollectionAppearance from "@/stores/collectionAppearance";
import { DEFAULT_COLLECTION_APPEARANCE } from "@/utils/collectionAppearance";
import CollectionMosaic from "./CollectionMosaic.vue";

describe("CollectionMosaic appearance", () => {
  it("shows live cover previews and updates when covers change", async () => {
    const wrapper = mount(CollectionMosaic, {
      props: {
        covers: ["/one.webp", "/two.webp", "/three.webp", "/four.webp"],
        appearance: { style: "folder", icon: "mdi-folder-outline" },
      },
    });
    expect(wrapper.findAll(".coll-mosaic__folder img")).toHaveLength(3);
    await wrapper.setProps({ covers: ["/new.webp"] });
    expect(wrapper.get("img").attributes("src")).toBe("/new.webp");
  });

  it("handles empty folders and icon-only artwork", async () => {
    const wrapper = mount(CollectionMosaic, {
      props: {
        covers: [],
        appearance: { style: "folder", icon: "mdi-folder-outline" },
      },
    });
    expect(wrapper.find(".coll-mosaic__folder").exists()).toBe(true);
    expect(wrapper.findAll("img")).toHaveLength(0);
    await wrapper.setProps({
      covers: ["/cover.webp"],
      appearance: { style: "icon", icon: "mdi-heart-outline" },
    });
    expect(wrapper.find(".coll-mosaic__empty--icon").exists()).toBe(true);
    expect(wrapper.findAll("img")).toHaveLength(0);
  });

  it("reflects saved changes without changing the covers", async () => {
    const store = storeCollectionAppearance();
    store.set("regular", 99, DEFAULT_COLLECTION_APPEARANCE);
    const wrapper = mount(CollectionMosaic, {
      props: {
        collectionKind: "regular",
        collectionId: 99,
        covers: ["/cover.webp"],
      },
    });
    expect(wrapper.get("img").attributes("src")).toBe("/cover.webp");
    store.set("regular", 99, { style: "folder", icon: "mdi-trophy-outline" });
    await nextTick();
    expect(wrapper.find(".coll-mosaic__folder").exists()).toBe(true);
    store.set("regular", 99, DEFAULT_COLLECTION_APPEARANCE);
    await nextTick();
    expect(wrapper.find(".coll-mosaic__folder").exists()).toBe(false);
    expect(wrapper.get("img").attributes("src")).toBe("/cover.webp");
  });
});
