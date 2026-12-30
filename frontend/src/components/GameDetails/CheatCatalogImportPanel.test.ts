import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CheatCatalogImportPanel from "./CheatCatalogImportPanel.vue";

vi.mock("vue-i18n");
const { importBatch, success, error } = vi.hoisted(() => ({
  importBatch: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/services/api/cheatCatalog", () => ({
  default: { importBatch },
}));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ success, error }),
}));

const sha1 = "a".repeat(40);
const manifest = {
  file_sha1: sha1,
  license: "CC-BY-SA-4.0",
  source: "Sample creator and URL",
  entries: [{ title: "Test", code: "EXAMPLE", format: "other" }],
};

async function open() {
  const wrapper = mount(CheatCatalogImportPanel, {
    props: {
      romId: 23,
      files: [{ id: 3, file_name: "game.bin", file_sha1: sha1 }],
    },
  });
  await wrapper.get("button").trigger("click");
  return wrapper;
}

describe("CheatCatalogImportPanel", () => {
  beforeEach(() => {
    importBatch.mockClear();
    importBatch.mockResolvedValue({ data: { imported: 1, skipped: 0 } });
  });

  it("requires a matching hash and acknowledgement before importing", async () => {
    const wrapper = await open();
    await wrapper.get("textarea").setValue(JSON.stringify(manifest));
    expect(wrapper.text()).toContain("game.bin");
    expect(importBatch).not.toHaveBeenCalled();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    const action = wrapper
      .findAll("button")
      .find((button) => button.text() === "rom.cheat-import");
    expect(action).toBeDefined();
    await action!.trigger("click");
    await flushPromises();
    expect(importBatch).toHaveBeenCalledWith(23, {
      ...manifest,
      file_id: 3,
      attribution_confirmed: true,
    });
    expect(wrapper.emitted("imported")).toHaveLength(1);
    wrapper.unmount();
  });

  it("rejects a manifest for a different game file", async () => {
    const wrapper = await open();
    await wrapper
      .get("textarea")
      .setValue(JSON.stringify({ ...manifest, file_sha1: "b".repeat(40) }));
    expect(wrapper.text()).toContain("rom.cheat-import-mismatch");
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    expect(importBatch).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
