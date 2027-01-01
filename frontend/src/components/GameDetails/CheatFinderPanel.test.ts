import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import CheatFinderPanel from "./CheatFinderPanel.vue";

vi.mock("vue-i18n");

const HTML = `<table><tr><th>Effect</th><th>Code</th></tr>
  <tr><td>Pawmot - Level 20</td><td>Y0AS0B1R1B1R1R1</td></tr>
  <tr><td>Already saved</td><td>OLD-CODE</td></tr></table>
  <a href="https://gamefaqs.gamespot.com/">GameFAQs</a>`;

function make() {
  return mount(CheatFinderPanel, {
    props: {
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
