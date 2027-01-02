import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import HomeTvSpotlight from "./HomeTvSpotlight.vue";

const { play, resumePlaying, playPath } = vi.hoisted(() => ({
  play: vi.fn(),
  resumePlaying: vi.fn(),
  playPath: vi.fn(),
}));
const canResumePlaying = ref(true);

vi.mock("vue-i18n");
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/composables/useGameActions", () => ({
  useGameActions: () => ({ play, resumePlaying, playPath, canResumePlaying }),
}));
vi.mock("@/components/shared/GameCover.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/lib", () => ({
  RButton: { template: "<button><slot /></button>" },
}));

describe("Home TV spotlight", () => {
  beforeEach(() => {
    canResumePlaying.value = true;
    playPath.mockReturnValue("/rom/7/ejs");
  });

  it("uses the canonical resume action for a played game", async () => {
    const wrapper = mount(HomeTvSpotlight, {
      props: {
        rom: romFixture({
          id: 7,
          name: "Resume me",
          rom_user: romUserFixture({ last_played: "2026-12-31T12:00:00Z" }),
        }),
      },
    });
    expect(wrapper.get("h2").text()).toBe("Resume me");
    expect(wrapper.get('[data-test="tv-launch"]').text()).toBe("play.resume");
    await wrapper.get('[data-test="tv-launch"]').trigger("click");
    expect(resumePlaying).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
  });

  it("uses normal Play for a new game", async () => {
    const wrapper = mount(HomeTvSpotlight, { props: { rom: romFixture() } });
    expect(wrapper.get('[data-test="tv-launch"]').text()).toBe("play.play");
    await wrapper.get('[data-test="tv-launch"]').trigger("click");
    expect(play).toHaveBeenCalledOnce();
    expect(resumePlaying).not.toHaveBeenCalled();
  });

  it("still offers details when no player is available", () => {
    playPath.mockReturnValue(null);
    const wrapper = mount(HomeTvSpotlight, { props: { rom: romFixture() } });
    expect(wrapper.find('[data-test="tv-launch"]').exists()).toBe(false);
    expect(wrapper.get('[data-test="tv-details"]').text()).toBe(
      "common.details",
    );
  });
});
