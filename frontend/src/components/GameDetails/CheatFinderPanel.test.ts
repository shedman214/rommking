import { mount } from "@vue/test-utils";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import CheatFinderPanel from "./CheatFinderPanel.vue";

vi.mock("vue-i18n");

const api = vi.hoisted(() => ({ libretro: vi.fn(), page: vi.fn() }));
vi.mock("@/services/api/cheatCodes", () => ({ default: api }));

const HTML = `<table><tr><th>Effect</th><th>Code</th></tr>
  <tr><td>Pawmot - Level 20</td><td>Y0AS0B1R1B1R1R1</td></tr>
  <tr><td>Already saved</td><td>OLD-CODE</td></tr></table>
  <a href="https://gamefaqs.gamespot.com/">GameFAQs</a>`;

function make() {
  return mount(CheatFinderPanel, {
    props: {
      romId: 7,
      game: "Pokemon Scarlet",
      platform: "Switch",
      region: "USA",
      disabled: false,
      existingCodes: ["OLD-CODE"],
    },
  });
}

function paste(html: string, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (kind: string) => (kind === "text/html" ? html : text) },
  });
  return event;
}

describe("CheatFinderPanel paste import", () => {
  it("lists pasted GameFAQs cheats and saves the checked ones", async () => {
    const wrapper = make();
    const area = wrapper.get("textarea");
    const event = paste(
      HTML,
      "Effect\tCode\nPawmot - Level 20\tY0AS0B1R1B1R1R1",
    );
    area.element.dispatchEvent(event);
    await wrapper.vm.$nextTick();
    expect(event.defaultPrevented).toBe(true);
    expect(wrapper.text()).toContain("Y0AS0B1R1B1R1R1");
    expect(wrapper.text()).not.toContain("OLD-CODE");

    await wrapper
      .findAll("input")
      .find((input) => input.attributes("maxlength") === "120")!
      .setValue("1.0.0");
    const boxes = wrapper.findAll('input[type="checkbox"]');
    await boxes.at(-1)!.setValue(true);
    const save = wrapper
      .findAll("button")
      .find((button) => button.text().startsWith("common.save ("));
    expect(save?.text()).toBe("common.save (1)");
    await save!.trigger("click");
    expect(wrapper.emitted("save")?.[0]?.[0]).toEqual([
      {
        title: "Pawmot - Level 20",
        code: "Y0AS0B1R1B1R1R1",
        category: "GameFAQs",
        version: "1.0.0",
        favorite: false,
        is_public: false,
      },
    ]);
  });

  it("reads typed text and shows an error when nothing is found", async () => {
    const wrapper = make();
    await wrapper.get("textarea").setValue("just some words");
    const read = wrapper
      .findAll("button")
      .find((button) => button.text() === "rom.cheat-finder-paste-read");
    await read!.trigger("click");
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "rom.cheat-finder-paste-invalid",
    );

    await wrapper.get("textarea").setValue("Effect\tCode\nLives\t1234");
    await read!.trigger("click");
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("1234");
  });
});

const CHT = `cheats = 2
cheat0_desc = "Infinite Lives"
cheat0_code = "FFFE12:09"
cheat1_desc = "Max Rings"
cheat1_code = "FFFE20:FF"`;

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

function button(wrapper: ReturnType<typeof make>, text: string) {
  return wrapper.findAll("button").find((b) => b.text() === text)!;
}

function linkInput(wrapper: ReturnType<typeof make>) {
  return wrapper
    .findAll("input")
    .find((input) => input.attributes("maxlength") === "2048")!;
}

describe("CheatFinderPanel automatic import", () => {
  afterEach(() => {
    api.libretro.mockReset();
    api.page.mockReset();
  });

  it("lists the RetroArch cheat file for this ROM version", async () => {
    api.libretro.mockResolvedValue({
      data: {
        system: "Sega - Mega Drive - Genesis",
        matches: ["Sonic 2 (World) (Rev A).cht", "Sonic 2 (World).cht"],
        name: "Sonic 2 (World) (Rev A).cht",
        content: CHT,
      },
    });
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const wrapper = make();
    await button(wrapper, "rom.cheat-libretro-find").trigger("click");
    await flush();
    expect(api.libretro).toHaveBeenCalledWith(7, undefined);
    // The list below the file and paste boxes is brought into view.
    expect(scroll).toHaveBeenCalled();
    expect(wrapper.text()).toContain("FFFE12:09");
    expect(wrapper.text()).toContain('rom.cheat-libretro-count:{"n":2}');
    const version = wrapper
      .findAll("input")
      .find((input) => input.attributes("maxlength") === "120")!;
    expect((version.element as HTMLInputElement).value).toBe(
      "Sonic 2 (World) (Rev A)",
    );
    // Nothing is chosen for the user.
    expect(
      wrapper
        .findAll("button")
        .some((b) => b.text().startsWith("common.save (")),
    ).toBe(true);
    expect(wrapper.text()).toContain("common.save (0)");
  });

  it("says so when no cheat file matches, or the database is down", async () => {
    api.libretro.mockResolvedValueOnce({
      data: { system: null, matches: [], name: null, content: null },
    });
    const wrapper = make();
    await button(wrapper, "rom.cheat-libretro-find").trigger("click");
    await flush();
    expect(wrapper.text()).toContain("rom.cheat-libretro-none");

    api.libretro.mockRejectedValueOnce(new Error("down"));
    await button(wrapper, "rom.cheat-libretro-find").trigger("click");
    await flush();
    expect(wrapper.text()).toContain("rom.cheat-libretro-error");
  });

  it("imports a supported page through the server without opening it", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    api.page.mockResolvedValue({
      data: {
        url: "https://gamehacking.org/game/1",
        html: "<table><tr><th>Effect</th><th>Code</th></tr><tr><td>Lives</td><td>ABCD-1234</td></tr></table>",
      },
    });
    const wrapper = make();
    await linkInput(wrapper).setValue("https://gamehacking.org/game/1");
    await button(wrapper, "rom.cheat-finder-import-direct").trigger("click");
    await flush();
    expect(api.page).toHaveBeenCalledWith("https://gamehacking.org/game/1");
    expect(open).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("ABCD-1234");
    expect(wrapper.text()).toContain('rom.cheat-finder-direct-done:{"n":1}');
  });

  it("asks to wait when the site's read delay applies", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    api.page.mockRejectedValue(
      new AxiosError("busy", "429", undefined, undefined, {
        status: 429,
        statusText: "Too Many Requests",
        headers: { "retry-after": "12" },
        config: { headers: new AxiosHeaders() },
        data: {},
      }),
    );
    const wrapper = make();
    await linkInput(wrapper).setValue("https://www.cheatcc.com/articles/x/");
    await button(wrapper, "rom.cheat-finder-import-direct").trigger("click");
    await flush();
    expect(wrapper.text()).toContain('rom.cheat-finder-busy:{"n":12}');
    expect(open).not.toHaveBeenCalled();
  });

  it("opens GameFAQs and reads the copied page from the clipboard on return", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const blob = (value: string) => ({ text: () => Promise.resolve(value) });
    const read = vi.fn().mockResolvedValue([
      {
        types: ["text/html", "text/plain"],
        getType: (kind: string) =>
          Promise.resolve(
            blob(
              kind === "text/html"
                ? HTML
                : "Pawmot - Level 20\tY0AS0B1R1B1R1R1",
            ),
          ),
      },
    ]);
    Object.defineProperty(navigator, "clipboard", {
      value: { read },
      configurable: true,
    });
    const wrapper = make();
    await linkInput(wrapper).setValue(
      "https://gamefaqs.gamespot.com/switch/scarlet/cheats",
    );
    await button(wrapper, "rom.cheat-finder-open-import").trigger("click");
    await flush();
    expect(open).toHaveBeenCalled();
    expect(api.page).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("focus"));
    await flush();
    await flush();
    expect(read).toHaveBeenCalled();
    expect(wrapper.text()).toContain("Y0AS0B1R1B1R1R1");
    expect(wrapper.text()).toContain("rom.cheat-finder-clipboard-read");
    wrapper.unmount();
  });
});
