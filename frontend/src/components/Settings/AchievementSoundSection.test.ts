import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUISettings } from "@/composables/useUISettings";
import storeAuth from "@/stores/auth";
import { responseError } from "@/test-utils/serverError";
import { userFixture } from "@/utils/user.fixtures";
import AchievementSoundSection from "./AchievementSoundSection.vue";

const { put, del, playSound, snackbarError, snackbarSuccess } = vi.hoisted(
  () => ({
    put: vi.fn(),
    del: vi.fn(),
    playSound: vi.fn(),
    snackbarError: vi.fn(),
    snackbarSuccess: vi.fn(),
  }),
);

vi.mock("vue-i18n");
vi.mock("@/services/api", () => ({ default: { put, delete: del } }));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ success: snackbarSuccess, error: snackbarError }),
}));
vi.mock("@/composables/useAchievementSound", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/composables/useAchievementSound")>();
  return {
    ...real,
    useAchievementSound: () => ({ ...real.useAchievementSound(), playSound }),
  };
});

function pickFile(wrapper: ReturnType<typeof mount>, file: File) {
  const input = wrapper.find<HTMLInputElement>(
    "[data-testid=achievement-sound-file]",
  );
  Object.defineProperty(input.element, "files", {
    value: [file],
    configurable: true,
  });
  return input.trigger("change");
}

beforeEach(() => {
  for (const fn of [put, del, playSound, snackbarError, snackbarSuccess]) {
    fn.mockReset();
  }
  storeAuth().user = userFixture({ id: 4 });
  const s = useUISettings();
  s.achievementSound.value = "retro";
  s.achievementSoundRandom.value = false;
  s.achievementSoundCustom.value = false;
});

describe("AchievementSoundSection", () => {
  it("starts on Retro, marked as the default, with random off", () => {
    const wrapper = mount(AchievementSoundSection);

    const retro = wrapper.find("[data-testid=achievement-sound-retro]");
    expect(retro.attributes("aria-checked")).toBe("true");
    expect(retro.text()).toContain("settings.achievement-sound-default");
    expect(wrapper.findAll("[role=radio]")).toHaveLength(6);
    expect(useUISettings().achievementSoundRandom.value).toBe(false);
  });

  it("picks a sound and previews one", async () => {
    const wrapper = mount(AchievementSoundSection);

    await wrapper.find("[data-testid=achievement-sound-pop]").trigger("click");
    await wrapper
      .find("[data-testid=achievement-sound-play-trophy]")
      .trigger("click");

    expect(useUISettings().achievementSound.value).toBe("pop");
    expect(playSound).toHaveBeenCalledWith("trophy");
  });

  it("can be turned off", async () => {
    const wrapper = mount(AchievementSoundSection);

    await wrapper.find("[data-testid=achievement-sound-off]").trigger("click");

    expect(useUISettings().achievementSound.value).toBe("off");
  });

  it("asks for a file when Your own is picked before uploading", async () => {
    const wrapper = mount(AchievementSoundSection, { attachTo: document.body });
    const input = wrapper.find<HTMLInputElement>(
      "[data-testid=achievement-sound-file]",
    );
    const click = vi.spyOn(input.element, "click");

    await wrapper
      .find("[data-testid=achievement-sound-custom]")
      .trigger("click");

    expect(click).toHaveBeenCalled();
    expect(useUISettings().achievementSound.value).toBe("retro");
    wrapper.unmount();
  });

  it("uploads a sound and switches to it", async () => {
    put.mockResolvedValue({});
    const wrapper = mount(AchievementSoundSection);

    await pickFile(
      wrapper,
      new File(["ID3"], "ding.mp3", { type: "audio/mpeg" }),
    );
    await flushPromises();

    expect(put).toHaveBeenCalledWith(
      "/users/4/achievement-sound",
      expect.any(FormData),
      expect.anything(),
    );
    const s = useUISettings();
    expect(s.achievementSoundCustom.value).toBe(true);
    expect(s.achievementSound.value).toBe("custom");
    expect(snackbarSuccess).toHaveBeenCalled();
  });

  it("refuses files over 1 MB without uploading", async () => {
    const wrapper = mount(AchievementSoundSection);

    await pickFile(
      wrapper,
      new File([new Uint8Array(1024 * 1024 + 1)], "big.mp3"),
    );
    await flushPromises();

    expect(put).not.toHaveBeenCalled();
    expect(snackbarError).toHaveBeenCalledWith(
      "settings.achievement-sound-too-big",
      expect.anything(),
    );
  });

  it("says when the server refuses the file type", async () => {
    put.mockRejectedValue(responseError(400, {}));
    const wrapper = mount(AchievementSoundSection);

    await pickFile(wrapper, new File(["<html>"], "evil.mp3"));
    await flushPromises();

    expect(snackbarError).toHaveBeenCalledWith(
      "settings.achievement-sound-wrong-type",
      expect.anything(),
    );
    expect(useUISettings().achievementSoundCustom.value).toBe(false);
  });

  it("removes the own sound and goes back to Retro", async () => {
    const s = useUISettings();
    s.achievementSoundCustom.value = true;
    s.achievementSound.value = "custom";
    del.mockResolvedValue({});
    const wrapper = mount(AchievementSoundSection);

    const remove = wrapper
      .findAll(".r-as__actions button")
      .find((b) => b.text().includes("settings.achievement-sound-remove"));
    await remove!.trigger("click");
    await flushPromises();

    expect(del).toHaveBeenCalledWith("/users/4/achievement-sound");
    expect(s.achievementSoundCustom.value).toBe(false);
    expect(s.achievementSound.value).toBe("retro");
  });
});
