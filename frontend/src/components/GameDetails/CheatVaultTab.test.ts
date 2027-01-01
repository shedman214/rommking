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
const {
  copy,
  confirm,
  list,
  shared,
  setSharing,
  create,
  update,
  remove,
  error,
  success,
  shareCheats,
} = vi.hoisted(() => ({
  copy: vi.fn().mockResolvedValue(true),
  confirm: vi.fn().mockResolvedValue(true),
  list: vi.fn(),
  shared: vi.fn(),
  setSharing: vi.fn(),
  success: vi.fn(),
  shareCheats: { value: false },
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/stores/auth", async () => {
  const { reactive } = await import("vue");
  const auth = reactive({ user: { id: 1, oauth_scopes: ["roms.user.write"] } });
  return { default: () => auth };
});
vi.mock("@/services/api/cheatCodes", () => ({
  default: { list, shared, setSharing, create, update, remove },
}));
vi.mock("@/composables/useClipboard", () => ({
  useClipboard: () => ({ copy }),
}));
vi.mock("@/composables/useConfirm", () => ({
  useConfirm: () => confirm,
}));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error, success }),
}));
vi.mock("@/composables/useUISettings", async () => {
  const { ref } = await import("vue");
  const setting = ref(false);
  return {
    useUISettings: () => {
      // Tests read and set the account-wide choice through `shareCheats`.
      Object.defineProperty(shareCheats, "value", {
        get: () => setting.value,
        set: (v: boolean) => (setting.value = v),
        configurable: true,
      });
      return { shareCheats: setting };
    },
  };
});

const auth = storeAuth();
const entry: CheatCodeSchema = {
  id: 1,
  title: "Extra lives",
  category: "Lives",
  version: "US",
  code: "EXAMPLE-CODE",
  favorite: false,
  is_public: false,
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
    shared.mockResolvedValue({ data: [] });
    setSharing.mockResolvedValue({ data: { updated: 1 } });
    shareCheats.value = false;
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
      is_public: false,
      description: "",
      buttons: "",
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

  it("folds long groups and toggles a code from the keyboard", async () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      ...entry,
      id: 10 + i,
      title: `Code ${i}`,
      code: `CODE-${i}`,
    }));
    list.mockResolvedValue({ data: many });
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    const head = wrapper.get(".r-cheat-vault__group-head");
    expect(head.attributes("aria-expanded")).toBe("false");
    expect(head.text()).toContain("Lives · US");
    expect(wrapper.findAll(".r-cheat-vault__row")).toHaveLength(0);
    await head.trigger("click");
    expect(wrapper.findAll(".r-cheat-vault__row")).toHaveLength(7);
    const code = wrapper.get(".r-cheat-vault__code--row");
    expect(code.attributes("role")).toBe("button");
    expect(code.attributes("aria-expanded")).toBe("false");
    await code.trigger("keydown", { key: "Enter" });
    expect(code.classes()).toContain("r-cheat-vault__code--open");
    expect(code.attributes("aria-expanded")).toBe("true");
    await code.trigger("keydown", { key: " " });
    expect(code.classes()).not.toContain("r-cheat-vault__code--open");
    wrapper.unmount();
  });

  it("orders groups and codes naturally with uncategorised codes last", async () => {
    list.mockResolvedValue({
      data: [
        { ...entry, id: 20, title: "Moon jump", category: "", version: "" },
        { ...entry, id: 21, title: "Level 10", category: "Levels" },
        { ...entry, id: 22, title: "Level 2", category: "Levels" },
      ],
    });
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    const heads = wrapper.findAll(".r-cheat-vault__group-head");
    expect(heads.map((head) => head.text())).toEqual([
      expect.stringContaining("Levels · US"),
      expect.stringContaining("rom.cheat-group-other"),
    ]);
    expect(
      wrapper.findAll(".r-cheat-vault__row strong").map((row) => row.text()),
    ).toEqual(["Level 2", "Level 10", "Moon jump"]);
    wrapper.unmount();
  });

  it("copies text and updates a favorite on the server", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    await wrapper.get('[aria-label="rom.cheat-copy"]').trigger("click");
    expect(copy).toHaveBeenCalledWith("EXAMPLE-CODE");
    // Each cheat says what it does and how to turn it on.
    const help = wrapper.get('[data-test="cheat-help"]').text();
    expect(help).toContain("rom.cheat-how-menu");
    // "Extra lives" already says what it does, so it is not repeated.
    expect(help).not.toContain("rom.cheat-what");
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
      is_public: false,
      description: "",
      buttons: "",
    });
    wrapper.unmount();
  });

  it("lists cheats other users shared and saves a private copy", async () => {
    shared.mockResolvedValue({
      data: [
        {
          id: 9,
          title: "Debug Mode",
          code: "SHARED-CODE",
          category: "GameFAQs GEN",
          version: "",
          owner: "player2",
        },
      ],
    });
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    expect(shared).toHaveBeenCalledWith(23);
    const section = wrapper.get('[data-test="cheat-shared"]');
    expect(section.text()).toContain("SHARED-CODE");
    expect(section.text()).toContain('rom.cheat-shared-by:{"name":"player2"}');
    const save = section
      .findAll("button")
      .find((item) => item.text() === "rom.cheat-save-mine")!;
    await save.trigger("click");
    await flushPromises();
    expect(create).toHaveBeenCalledWith(23, {
      title: "Debug Mode",
      code: "SHARED-CODE",
      category: "GameFAQs GEN",
      version: "",
      favorite: false,
      is_public: false,
      description: "",
      buttons: "",
    });
    wrapper.unmount();
  });

  it("shares every cheat on every game and starts new ones public", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await flushPromises();
    expect(wrapper.text()).toContain("rom.cheat-private");
    await wrapper
      .get('.r-cheat-vault__sharing [role="switch"]')
      .trigger("click");
    await flushPromises();
    expect(setSharing).toHaveBeenCalledWith(true);
    expect(shareCheats.value).toBe(true);
    expect(success).toHaveBeenCalled();
    expect(wrapper.find(".r-cheat-vault__entry").text()).toContain(
      "rom.cheat-public",
    );

    const button = (label: string) =>
      wrapper.findAll("button").find((item) => item.text() === label)!;
    await button("common.add").trigger("click");
    const fields = wrapper.findAll(".r-cheat-vault__entry input");
    await fields[0]!.setValue("Moon jump");
    await wrapper.get(".r-cheat-vault__entry textarea").setValue("MOON");
    await button("common.save").trigger("click");
    await flushPromises();
    expect(create).toHaveBeenCalledWith(
      23,
      expect.objectContaining({ title: "Moon jump", is_public: true }),
    );
    wrapper.unmount();
  });
});
