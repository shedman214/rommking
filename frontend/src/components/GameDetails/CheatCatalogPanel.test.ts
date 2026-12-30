import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import storeAuth from "@/stores/auth";
import CheatCatalogPanel from "./CheatCatalogPanel.vue";

vi.mock("vue-i18n");
const { list, submit, review, copy, error } = vi.hoisted(() => ({
  list: vi.fn(),
  submit: vi.fn(),
  review: vi.fn(),
  copy: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/stores/auth", async () => {
  const { reactive } = await import("vue");
  const auth = reactive({
    user: { id: 1, role: "admin", oauth_scopes: ["roms.user.write"] },
  });
  return { default: () => auth };
});
vi.mock("@/services/api/cheatCatalog", () => ({
  default: { list, submit, review },
}));
vi.mock("@/composables/useClipboard", () => ({
  useClipboard: () => ({ copy }),
}));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error }),
}));

const sha1 = "a".repeat(40);
const entry = {
  id: 5,
  file_sha1: sha1,
  title: "Sample",
  code: "EXAMPLE",
  category: "",
  format: "other",
  source: "Manual",
  status: "pending",
};

describe("CheatCatalogPanel", () => {
  beforeEach(() => {
    storeAuth().user!.role = "admin";
    list.mockResolvedValue({
      data: {
        files: [{ id: 8, file_name: "game.bin", file_sha1: sha1 }],
        entries: [entry],
      },
    });
    review.mockResolvedValue({ data: { ...entry, status: "approved" } });
  });

  it("allows an administrator to approve a pending reference", async () => {
    const wrapper = mount(CheatCatalogPanel, { props: { romId: 23 } });
    await flushPromises();
    const button = wrapper
      .findAll("button")
      .find((item) => item.text() === "rom.cheat-catalog-approve");
    expect(button).toBeDefined();
    await button!.trigger("click");
    await flushPromises();
    expect(review).toHaveBeenCalledWith(23, 5, { status: "approved" });
    expect(wrapper.text()).toContain("rom.cheat-catalog-approved");
    wrapper.unmount();
  });

  it("does not expose review controls to ordinary users", async () => {
    storeAuth().user!.role = "user";
    const wrapper = mount(CheatCatalogPanel, { props: { romId: 23 } });
    await flushPromises();
    expect(wrapper.text()).not.toContain("rom.cheat-catalog-approve");
    expect(wrapper.text()).not.toContain("rom.cheat-catalog-reject");
    wrapper.unmount();
  });

  it("requires a scanned file before offering submissions", async () => {
    list.mockResolvedValueOnce({ data: { files: [], entries: [] } });
    const wrapper = mount(CheatCatalogPanel, { props: { romId: 23 } });
    await flushPromises();
    expect(wrapper.text()).toContain("rom.cheat-catalog-no-file");
    expect(wrapper.text()).not.toContain("rom.cheat-catalog-submit");
    wrapper.unmount();
  });
});
