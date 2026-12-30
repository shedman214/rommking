import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { romFixture } from "@/utils/rom.fixtures";
import HomeCinema from "./HomeCinema.vue";

vi.mock("vue-i18n");
vi.mock("@/lib", () => ({
  RButton: { template: "<button><slot /></button>" },
}));
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/components/shared/GameCover.vue", () => ({
  default: { template: "<div />" },
}));

const cinema = ref(false);
vi.mock("@/composables/useUserLocalStorage", () => ({
  useUserLocalStorage: () => cinema,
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
  });

  it("switches from Classic to Cinema and back", async () => {
    const wrapper = mountCinema();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);

    await wrapper.findAll("button")[1]!.trigger("click");
    expect(cinema.value).toBe(true);
    expect(wrapper.get("h2").text()).toBe("First");
    expect(wrapper.get("img").attributes("src")).toBe("/hero.jpg");

    await wrapper.findAll("button")[0]!.trigger("click");
    expect(cinema.value).toBe(false);
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
  });

  it("cycles between visible featured games", async () => {
    cinema.value = true;
    const wrapper = mountCinema();

    await wrapper.findAll("button")[3]!.trigger("click");
    expect(wrapper.get("h2").text()).toBe("Second");
    expect(wrapper.find("img").exists()).toBe(false);

    await wrapper.findAll("button")[3]!.trigger("click");
    expect(wrapper.get("h2").text()).toBe("First");
  });

  it("keeps the hero usable when the backdrop fails", async () => {
    cinema.value = true;
    const wrapper = mountCinema();
    await wrapper.get("img").trigger("error");
    expect(wrapper.find("img").exists()).toBe(false);
    expect(wrapper.get("h2").text()).toBe("First");
  });
});
