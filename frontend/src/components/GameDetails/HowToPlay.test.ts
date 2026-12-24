import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import HowToPlay from "./HowToPlay.vue";

vi.mock("@/services/api", () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: [{ rom_id: 932, name: "Pokémon Stadium" }],
    }),
  },
}));

describe("HowToPlay", () => {
  it("shows the basics for every game", () => {
    const text = mount(HowToPlay, { props: { platformSlug: "gba" } }).text();
    expect(text).toContain("How to play");
    expect(text).toContain("Esc twice");
    expect(text).not.toContain("Point-and-click");
  });

  it("adds the platform's own notes", () => {
    const text = mount(HowToPlay, {
      props: { platformSlug: "scummvm" },
    }).text();
    expect(text).toContain("Point-and-click");
    expect(text).toContain("game's own menu");
  });

  it("explains playing together only for games with 2 or more players", () => {
    const solo = mount(HowToPlay, {
      props: { platformSlug: "snes", playerCount: "1" },
    });
    expect(solo.find("[data-guide=multiplayer]").exists()).toBe(false);
    const party = mount(HowToPlay, {
      props: { platformSlug: "n64", playerCount: "1-4" },
    });
    const guide = party.find("[data-guide=multiplayer]");
    expect(guide.text()).toContain("up to 4 players");
    expect(guide.text()).toContain("Multiplayer mode");
    expect(guide.text()).toContain("Join");
    expect(guide.text()).toContain("Phones and tablets");
  });

  it("covers games for exactly two players", () => {
    const text = mount(HowToPlay, {
      props: { platformSlug: "snes", playerCount: "1-2" },
    })
      .find("[data-guide=multiplayer]")
      .text();
    expect(text).toContain("(2 players)");
  });

  it("explains changing discs for a separate-disc entry", () => {
    const text = mount(HowToPlay, {
      props: {
        platformSlug: "psx",
        fsName: "Final Fantasy IX (USA) (Disc 2)",
        fileNames: ["Final Fantasy IX (USA) (Disc 2).chd"],
      },
    })
      .find("[data-guide=discs]")
      .text();
    expect(text).toContain("next disc's entry");
    expect(text).toContain("memory card");
    expect(text).not.toContain("Swap disc");
  });

  it("points to Swap disc when the discs share one playlist", () => {
    const text = mount(HowToPlay, {
      props: {
        platformSlug: "psx",
        fsName: "Final Fantasy VII",
        fileNames: [
          "Final Fantasy VII.m3u",
          "Final Fantasy VII (Disc 1).chd",
          "Final Fantasy VII (Disc 2).chd",
        ],
      },
    })
      .find("[data-guide=discs]")
      .text();
    expect(text).toContain("Swap disc");
  });

  it("shows no disc guide for single-disc games", () => {
    const wrapper = mount(HowToPlay, {
      props: { platformSlug: "psx", fsName: "Crash Bandicoot (USA)" },
    });
    expect(wrapper.find("[data-guide=discs]").exists()).toBe(false);
  });

  it("tells Pokémon Red players it works with both Stadiums", () => {
    const text = mount(HowToPlay, {
      props: { platformSlug: "gb", gameName: "Pokémon Red Version" },
    })
      .find("[data-guide=transferpak]")
      .text();
    expect(text).toContain("Pokémon Stadium & Stadium 2");
  });

  it("tells Gold players it works with Stadium 2 only", () => {
    const text = mount(HowToPlay, {
      props: { platformSlug: "gbc", gameName: "Pokémon Gold Version" },
    })
      .find("[data-guide=transferpak]")
      .text();
    expect(text).toContain("Pokémon Stadium 2");
    expect(text).not.toContain("Stadium &");
  });

  it("explains the Transfer Pak on Stadium itself", () => {
    const text = mount(HowToPlay, {
      props: { platformSlug: "n64", gameName: "Pokémon Stadium 2" },
    })
      .find("[data-guide=transferpak]")
      .text();
    expect(text).toContain("Gold, Silver or Crystal");
    expect(text).toContain("Transfer Pak");
  });

  it("adds nothing for other games", () => {
    const wrapper = mount(HowToPlay, {
      props: { platformSlug: "gb", gameName: "Pokémon Pinball" },
    });
    expect(wrapper.find("[data-guide=transferpak]").exists()).toBe(false);
  });

  it("links the paired games", async () => {
    const wrapper = mount(HowToPlay, {
      props: {
        platformSlug: "gb",
        gameName: "Pokémon Yellow Version",
        romId: 971,
      },
      global: {
        stubs: {
          RouterLink: { props: ["to"], template: '<a :href="to"><slot /></a>' },
        },
      },
    });
    await flushPromises();
    const link = wrapper.find('[data-guide=transferpak] a[href="/rom/932"]');
    expect(link.exists()).toBe(true);
    expect(link.text()).toBe("Pokémon Stadium");
  });
});
