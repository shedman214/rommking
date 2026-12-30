import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RACommunityChallenges } from "@/__generated__";
import storeAuth from "@/stores/auth";
import { userFixture } from "@/utils/user.fixtures";
import CommunityChallengesWidget from "./CommunityChallengesWidget.vue";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ default: { get } }));
vi.mock("vue-i18n");

const summary: RACommunityChallenges = {
  sharing_players: 2,
  weekly: {
    start: "2026-12-28",
    end: "2027-01-04",
    earned: 60,
    goal: 50,
    contributors: [
      { user_id: 1, username: "first", unlocks: 40 },
      { user_id: 2, username: "second", unlocks: 20 },
    ],
  },
  monthly: {
    start: "2026-12-01",
    end: "2027-01-01",
    earned: 100,
    goal: 200,
    contributors: [
      { user_id: 2, username: "second", unlocks: 60 },
      { user_id: 1, username: "first", unlocks: 40 },
    ],
  },
};

describe("CommunityChallengesWidget", () => {
  // Braces matter: a function returned from beforeEach runs as teardown.
  beforeEach(() => {
    get.mockReset();
    setActivePinia(createPinia());
  });

  it("shows both goals and caps completed progress at 100 percent", async () => {
    get.mockResolvedValue({ data: summary });
    const wrapper = mount(CommunityChallengesWidget);
    await flushPromises();

    expect(get).toHaveBeenCalledExactlyOnceWith(
      "/achievements/community-challenges",
    );
    expect(
      wrapper
        .findAll('[role="progressbar"]')
        .map((bar) => bar.attributes("aria-valuenow")),
    ).toEqual(["100", "50"]);
    wrapper.unmount();
  });

  it("refreshes and displays ranked contributions and only completed badges", async () => {
    get.mockResolvedValue({ data: summary });
    const wrapper = mount(CommunityChallengesWidget, {
      attachTo: document.body,
    });
    await flushPromises();
    await wrapper.get('[aria-label="home.community-open"]').trigger("click");
    await flushPromises();

    expect(get).toHaveBeenCalledTimes(2);
    const dialog = document.body.querySelector(".r-community-detail");
    const names = [
      ...(dialog?.querySelectorAll(".r-community-detail__name") ?? []),
    ];
    expect(names.map((name) => name.textContent)).toEqual([
      "first",
      "second",
      "second",
      "first",
    ]);
    expect(dialog?.textContent?.match(/home.community-achieved/g)).toHaveLength(
      1,
    );
    wrapper.unmount();
  });

  it("does not display imaginary zero progress when the endpoint fails", async () => {
    get.mockRejectedValue(new Error("offline"));
    const wrapper = mount(CommunityChallengesWidget);
    await flushPromises();

    expect(wrapper.text()).toContain("home.community-unavailable");
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("opens the details from the card and highlights your own progress", async () => {
    storeAuth().user = userFixture({ id: 2 });
    get.mockResolvedValue({ data: summary });
    const wrapper = mount(CommunityChallengesWidget, {
      attachTo: document.body,
    });
    await flushPromises();
    await wrapper.get('.r-community-widget[role="button"]').trigger("click");
    await flushPromises();

    const dialog = document.body.querySelector(".r-community-detail");
    const mineRows = [
      ...(dialog?.querySelectorAll(".r-community-detail__me") ?? []),
    ];
    expect(mineRows).toHaveLength(2);
    expect(
      [...(dialog?.querySelectorAll(".r-community-detail__mine") ?? [])].map(
        (el) => el.textContent?.trim(),
      ),
    ).toEqual([
      `home.community-yours:${JSON.stringify({ count: "20" })}`,
      `home.community-yours:${JSON.stringify({ count: "60" })}`,
    ]);
    wrapper.unmount();
  });
});
