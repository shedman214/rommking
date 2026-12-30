import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import CheatVaultTab from "./CheatVaultTab.vue";

vi.mock("vue-i18n");
const { copy, confirm } = vi.hoisted(() => ({
  copy: vi.fn().mockResolvedValue(true),
  confirm: vi.fn().mockResolvedValue(true),
}));
const auth = reactive({ user: { id: 1 } });
const vault = ref({});
vi.mock("@/stores/auth", () => ({ default: () => auth }));
vi.mock("@/composables/useUserLocalStorage", async () => {
  const actual = await vi.importActual<
    typeof import("@/composables/useUserLocalStorage")
  >("@/composables/useUserLocalStorage");
  return {
    ...actual,
    useUserLocalStorage: (key: string, initial: unknown) =>
      key === "cheat-vault" ? vault : actual.useUserLocalStorage(key, initial),
  };
});
vi.mock("@/composables/useClipboard", () => ({
  useClipboard: () => ({ copy }),
}));
vi.mock("@/composables/useConfirm", () => ({
  useConfirm: () => confirm,
}));

function open() {
  return mount(CheatVaultTab, { props: { romId: 23 } });
}

describe("CheatVaultTab", () => {
  beforeEach(() => {
    vault.value = {
      "23": [
        {
          id: "a",
          title: "Extra lives",
          category: "Lives",
          version: "US",
          code: "EXAMPLE-CODE",
          favorite: false,
        },
      ],
    };
    auth.user.id = 1;
  });

  it("requires acknowledgment again after switching games", async () => {
    const wrapper = open();
    expect(wrapper.text()).not.toContain("EXAMPLE-CODE");
    await wrapper.get('input[type="checkbox"]').setValue(true);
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
    auth.user.id = 2;
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).not.toContain("EXAMPLE-CODE");
    wrapper.unmount();
  });

  it("keeps new references with their game", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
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
    expect(wrapper.text()).toContain("EXAMPLE-SECOND");
    await wrapper.setProps({ romId: 24 });
    await wrapper.get('input[type="checkbox"]').setValue(true);
    expect(wrapper.text()).not.toContain("EXAMPLE-SECOND");
    wrapper.unmount();
  });

  it("copies text and toggles a favorite", async () => {
    const wrapper = open();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await wrapper.get('[aria-label="rom.cheat-copy"]').trigger("click");
    expect(copy).toHaveBeenCalledWith("EXAMPLE-CODE");
    await wrapper.get('[aria-label="rom.favorite"]').trigger("click");
    const favorite = wrapper.get('[aria-label="rom.remove-favorite"]');
    expect(favorite.attributes("aria-pressed")).toBe("true");
    wrapper.unmount();
  });
});
