import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/services/api";
import TransferPakPicker from "./TransferPakPicker.vue";

vi.mock("@/services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));

describe("TransferPakPicker", () => {
  beforeEach(() => {
    vi.mocked(api.put).mockResolvedValue({ data: {} });
  });

  it("shows nothing for games without a Transfer Pak", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        available: false,
        generation: null,
        saves: [],
        chosen_save_id: null,
      },
    });
    const wrapper = mount(TransferPakPicker, { props: { romId: 5 } });
    await flushPromises();
    expect(wrapper.find("[data-testid=transferpak]").exists()).toBe(false);
  });

  it("lists your saves and remembers the one you pick", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        available: true,
        generation: 1,
        chosen_save_id: null,
        saves: [
          {
            save_id: 17,
            rom_id: 971,
            game: "Pokémon Yellow Version",
            file_name: "yellow.srm",
            updated_at: "2026-12-16T00:16:52Z",
          },
        ],
      },
    });
    const wrapper = mount(TransferPakPicker, { props: { romId: 932 } });
    await flushPromises();
    expect(api.get).toHaveBeenCalledWith("/rommking/roms/932/transferpak");
    const select = wrapper.find("select");
    expect(select.text()).toContain("Pokémon Yellow Version");
    await select.setValue("17");
    await flushPromises();
    expect(api.put).toHaveBeenCalledWith("/rommking/roms/932/transferpak", {
      save_id: 17,
    });
  });

  it("explains where saves come from when there are none", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: { available: true, generation: 2, saves: [], chosen_save_id: null },
    });
    const wrapper = mount(TransferPakPicker, { props: { romId: 933 } });
    await flushPromises();
    expect(wrapper.text()).toContain("Gold, Silver or Crystal");
    expect(wrapper.text()).toContain("Play Pokémon");
  });
});
