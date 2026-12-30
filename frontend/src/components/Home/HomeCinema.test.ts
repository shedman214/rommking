import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { romFixture } from "@/utils/rom.fixtures";
import HomeCinema from "./HomeCinema.vue";

vi.mock("vue-i18n");
vi.mock("@/lib", () => ({
  RButton: { template: "<button><slot /></button>" },
  RSelect: { template: "<div class='rotate-select' />" },
}));
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/components/GameCard", () => ({
  GameCard: { template: "<div />" },
}));
vi.mock("@/components/shared/GameCover.vue", () => ({
  default: { template: "<div />" },
}));

const cinema = ref(false);
const savedLayout = ref("");
const rotate = ref(10);
vi.mock("@/composables/useUserLocalStorage", () => ({
  useUserLocalStorage: (key: string) =>
    key === "settings.homeLayout"
      ? savedLayout
      : key === "settings.homeCinemaRotate"
        ? rotate
        : cinema,
}));

function mountCinema() {
  return mount(HomeCinema, {
    props: {
      roms: [
        romFixture({
          id: 1,
          name: "First",
          media_urls: { fanart: "/hero.jpg" },
        }),
        romFixture({ id: 2, name: "Second" }),
      ],
    },
    global: {
      stubs: {
        RouterLink: { template: "<a><slot /></a>" },
        RButton: {
          template: "<button><slot /></button>",
        },
      },
    },
  });
}

describe("HomeCinema", () => {
  beforeEach(() => {
    cinema.value = false;
    savedLayout.value = "";
    rotate.value = 10;
  });

  it("moves to the next game every 10 seconds unless turned off", async () => {
    vi.useFakeTimers();
    try {
      cinema.value = true;
      const wrapper = mountCinema();
      expect(wrapper.get("h2").text()).toBe("First");
      await vi.advanceTimersByTimeAsync(9_000);
      expect(wrapper.get("h2").text()).toBe("First");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(wrapper.get("h2").text()).toBe("Second");

      await wrapper.get(".r-home-cinema__nav:not(.r-home-cinema__toolbar)").trigger("mouseenter");
      await vi.advanceTimersByTimeAsync(30_000);
      expect(wrapper.get("h2").text()).toBe("Second");
      await wrapper.get(".r-home-cinema__nav:not(.r-home-cinema__toolbar)").trigger("mouseleave");

      rotate.value = 0;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(wrapper.get("h2").text()).toBe("Second");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("switches from Classic to Cinema and back", async () => {
    const wrapper = mountCinema();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);

    await wrapper.findAll("button")[1]!.trigger("click");
    expect(savedLayout.value).toBe("cinema");
    expect(wrapper.get("h2").text()).toBe("First");
    expect(wrapper.get("img").attributes("src")).toBe(
      "/assets/romm/resources/roms/0/1/fanart/fanart.webp",
    );

    await wrapper.findAll("button")[0]!.trigger("click");
    expect(savedLayout.value).toBe("classic");
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
  });

  it("cycles between visible featured games", async () => {
    cinema.value = true;
    const wrapper = mountCinema();

    await wrapper.findAll("button")[5]!.trigger("click");
    expect(wrapper.get("h2").text()).toBe("Second");
    // No provider art or screenshot: only the page banner is tried.
    expect(wrapper.get("img").attributes("src")).toBe(
      "/assets/romm/resources/roms/0/2/fanart/fanart.webp",
    );

    await wrapper.findAll("button")[5]!.trigger("click");
    expect(wrapper.get("h2").text()).toBe("First");
  });

  it("retains the previous Cinema preference", () => {
    cinema.value = true;
    const wrapper = mountCinema();
    expect(wrapper.get("h2").text()).toBe("First");
    expect(wrapper.emitted("layout")).toEqual([["cinema"]]);
  });

  it("displays real game card slots in Cover Flow", async () => {
    const wrapper = mountCinema();
    await wrapper.findAll("button")[2]!.trigger("click");
    expect(savedLayout.value).toBe("cover-flow");
    expect(wrapper.findAll(".r-home-cinema__flow-item")).toHaveLength(2);
    expect(wrapper.get("h2").text()).toBe("First");
    await wrapper.findAll("button")[5]!.trigger("click");
    expect(wrapper.get("h2").text()).toBe("Second");
  });

  it("selects Handheld without displaying a cinematic hero", async () => {
    const wrapper = mountCinema();
    await wrapper.findAll("button")[3]!.trigger("click");
    expect(savedLayout.value).toBe("handheld");
    expect(wrapper.emitted("layout")?.at(-1)).toEqual(["handheld"]);
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
  });

  it("keeps the hero usable when the backdrop fails", async () => {
    cinema.value = true;
    const wrapper = mountCinema();
    const backdrop = () => wrapper.find(".r-home-cinema__backdrop");
    expect(backdrop().attributes("src")).toMatch(
      /\/roms\/\d+\/1\/fanart\/fanart\.webp$/,
    );
    await backdrop().trigger("error");
    expect(backdrop().attributes("src")).toBe("/hero.jpg");
    await backdrop().trigger("error");
    expect(wrapper.find("img").exists()).toBe(false);
    expect(wrapper.get("h2").text()).toBe("First");
  });
});
