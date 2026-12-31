import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheatCodePayload, CheatCodeSchema } from "@/__generated__";
import storeAuth from "@/stores/auth";
import CheatVaultTab from "./CheatVaultTab.vue";

vi.mock("vue-i18n");
vi.mock("./CheatCatalogPanel.vue", () => ({
  default: { template: '<div data-testid="cheat-catalog" />' },
}));
vi.mock("./CheatFinderPanel.vue", () => ({
  default: {
    name: "CheatFinderPanel",
    emits: ["save"],
    template: '<div data-testid="cheat-finder" />',
  },
}));
const { copy, confirm, list, create, update, remove, error } = vi.hoisted(
  () => ({
    copy: vi.fn().mockResolvedValue(true),
    confirm: vi.fn().mockResolvedValue(true),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    error: vi.fn(),
  }),
);
vi.mock("@/stores/auth", async () => {
  const { reactive } = await import("vue");
  const auth = reactive({ user: { id: 1, oauth_scopes: ["roms.user.write"] } });
  return { default: () => auth };
});
vi.mock("@/services/api/cheatCodes", () => ({
  default: { list, create, update, remove },
}));
vi.mock("@/composables/useClipboard", () => ({
  useClipboard: () => ({ copy }),
}));
vi.mock("@/composables/useConfirm", () => ({
  useConfirm: () => confirm,
}));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error }),
}));

const auth = storeAuth();
const entry: CheatCodeSchema = {
  id: 1,
  title: "Extra lives",
  category: "Lives",
  version: "US",
  code: "EXAMPLE-CODE",
  favorite: false,
};

function open() {
  return mount(CheatVaultTab, { props: { romId: 23 } });
}

describe("CheatVaultTab", () => {
  beforeEach(() => {
    auth.user!.id = 1;
    list.mockImplementation((romId: number) =>
      Promise.resolve({ data: romId === 23 ? [entry] : [] }),
    );
    create.mockImplementation((_romId: number, data: CheatCodePayload) =>
      Promise.resolve({ data: { ...data, id: 2 } }),
    );
    update.mockImplementation(
      (_romId: number, id: number, data: CheatCodePayload) =>
        Promise.resolve({ data: { ...data, id } }),
    );
    remove.mockResolvedValue({});
  });

  it("does not fetch until the disclosure is acknowledged", async () => {
    const wrapper = open();
    expect(list).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="cheat-catalog"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("EXAMPLE-CODE");
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    expect(list).toHaveBeenCalledWith(23);
    expect(wrapper.find('[data-testid="cheat-catalog"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("EXAMPLE-CODE");
    await wrapper.setProps({ romId: 24 });
    expect(wrapper.text()).not.toContain("EXAMPLE-CODE");
    expect(wrapper.get('input[type="checkbox"]').element).toHaveProperty(
      "checked",
      false,
    );
    wrapper.unmount();
  });

  it("closes the vault when the account changes", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    auth.user!.id = 2;
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).not.toContain("EXAMPLE-CODE");
    wrapper.unmount();
  });

  it("ignores a response from before the account changed", async () => {
    let resolve!: (value: { data: CheatCodeSchema[] }) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    auth.user!.id = 2;
    resolve({ data: [entry] });
    await flushPromises();
    expect(wrapper.text()).not.toContain("EXAMPLE-CODE");
    wrapper.unmount();
  });

  it("stores new references on the server for the current game", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    const button = (label: string) =>
      wrapper.findAll("button").find((item) => item.text() === label)!;
    await button("common.add").trigger("click");
    expect(button("common.save").attributes()).toHaveProperty("disabled");
    const fields = wrapper.findAll(".r-cheat-vault__entry input");
    await fields[0]!.setValue("Stage select");
    await fields[1]!.setValue("Unlockables");
    await fields[2]!.setValue("EU");
    await wrapper.get("textarea").setValue("EXAMPLE-SECOND");
    await button("common.save").trigger("click");
    await flushPromises();
    expect(create).toHaveBeenCalledWith(23, {
      title: "Stage select",
      category: "Unlockables",
      version: "EU",
      code: "EXAMPLE-SECOND",
      favorite: false,
    });
    expect(wrapper.text()).toContain("EXAMPLE-SECOND");
    await wrapper.setProps({ romId: 24 });
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    expect(wrapper.text()).not.toContain("EXAMPLE-SECOND");
    wrapper.unmount();
  });

  it("saves selected references and skips duplicate codes", async () => {
    const wrapper = mount(CheatVaultTab, {
      props: { romId: 23, gameName: "Example" },
    });
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    const finder = wrapper.findComponent({ name: "CheatFinderPanel" });
    expect(finder.exists()).toBe(true);
    finder.vm.$emit("save", [
      entry,
      { title: "Imported", code: "NEW-REFERENCE", version: "USA" },
    ]);
    await flushPromises();
    expect(create).toHaveBeenCalledWith(23, {
      title: "Imported",
      code: "NEW-REFERENCE",
      version: "USA",
    });
    expect(create).not.toHaveBeenCalledWith(23, entry);
    wrapper.unmount();
  });

  it("copies text and updates a favorite on the server", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    await wrapper.get('[aria-label="rom.cheat-copy"]').trigger("click");
    expect(copy).toHaveBeenCalledWith("EXAMPLE-CODE");
    await wrapper.get('[aria-label="rom.favorite"]').trigger("click");
    await flushPromises();
    const favorite = wrapper.get('[aria-label="rom.remove-favorite"]');
    expect(favorite.attributes("aria-pressed")).toBe("true");
    expect(update).toHaveBeenCalledWith(23, 1, {
      title: "Extra lives",
      category: "Lives",
      version: "US",
      code: "EXAMPLE-CODE",
      favorite: true,
    });
    wrapper.unmount();
  });
});
