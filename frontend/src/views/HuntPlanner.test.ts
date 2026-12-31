import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import type { HuntGame, HuntPlanner as Planner } from "@/__generated__";
import HuntPlanner from "./HuntPlanner.vue";

const { get, huntGoals } = vi.hoisted(() => ({
  get: vi.fn(),
  huntGoals: { value: "" },
}));

vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom", USER_PROFILE: "user-profile" },
}));
vi.mock("@/services/api/huntPlanner", () => ({ default: { get } }));
vi.mock("@/composables/useUISettings", async () => {
  const { ref: vueRef, watch } = await import("vue");
  const goals = vueRef(huntGoals.value);
  const mode = vueRef("casual");
  watch(goals, (v) => {
    huntGoals.value = v;
  });
  return {
    useUISettings: () => {
      goals.value = huntGoals.value;
      mode.value = "casual";
      return { huntGoals: goals, huntMode: mode };
    },
  };
});

function game(over: Partial<HuntGame>): HuntGame {
  return {
    rom_id: 1,
    name: "Game",
    platform: "NES",
    platform_slug: "nes",
    cover: null,
    ra_id: 1,
    achievements: 10,
    earned: 0,
    earned_hardcore: 0,
    points_total: null,
    points_earned: null,
    points_earned_hardcore: null,
    award: null,
    last_unlock: null,
    want_to_play: false,
    ...over,
  };
}

function planner(over: Partial<Planner> = {}): Planner {
  return {
    ra_username: "hunter",
    synced: true,
    started: [
      game({
        rom_id: 1,
        name: "Half",
        earned: 5,
        earned_hardcore: 5,
        points_total: 100,
      }),
      game({ rom_id: 2, name: "Nearly", earned: 9, award: "beaten-softcore" }),
      game({
        rom_id: 3,
        name: "Done",
        earned: 10,
        earned_hardcore: 10,
        award: "mastered",
      }),
    ],
    not_started: [game({ rom_id: 4, name: "Fresh", want_to_play: true })],
    not_started_total: 1,
    mastered: 1,
    beaten: 1,
    ...over,
  };
}

const Segmented = defineComponent({
  props: {
    items: { type: Array, default: () => [] },
    modelValue: { type: String, default: "" },
  },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      h(
        "div",
        { class: "seg" },
        (props.items as { id: string; label: string }[]).map((item) =>
          h(
            "button",
            {
              class: ["seg-item", { on: item.id === props.modelValue }],
              "data-id": item.id,
              onClick: () => emit("update:modelValue", item.id),
            },
            item.label,
          ),
        ),
      );
  },
});

function mountPage() {
  return mount(HuntPlanner, {
    global: {
      stubs: {
        RButton: { template: "<button><slot /></button>" },
        RAlert: { template: '<div class="alert"><slot /></div>' },
        REmptyState: {
          props: ["title", "hint"],
          template: '<p class="empty">{{ hint }}</p>',
        },
        RIcon: true,
        RProgressLinear: true,
        RSelect: true,
        RSpinner: true,
        RSegmentedControl: Segmented,
        "router-link": { template: "<a><slot /></a>" },
      },
    },
  });
}

const rowNames = (w: ReturnType<typeof mountPage>) =>
  w.findAll(".r-hunt__row .r-hunt__name").map((n) => n.text());

describe("HuntPlanner", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    huntGoals.value = "";
    get.mockResolvedValue(planner());
  });

  it("lists started sets closest to mastery first, without mastered ones", async () => {
    const wrapper = mountPage();
    await flushPromises();
    expect(get).toHaveBeenCalled();
    expect(rowNames(wrapper)).toEqual(["Nearly", "Half"]);
    expect(wrapper.find(".alert").exists()).toBe(false);
    const stats = wrapper.findAll(".r-hunt__stat-value").map((s) => s.text());
    expect(stats).toEqual(["2", "1", "1", "1"]);
  });

  it("switches to the not started list", async () => {
    const wrapper = mountPage();
    await flushPromises();
    await wrapper.get('.seg-item[data-id="new"]').trigger("click");
    expect(rowNames(wrapper)).toEqual(["Fresh"]);
    expect(wrapper.text()).toContain("hunt.want-to-play");
  });

  it("pins a hunt into My hunts and saves it to the UI settings", async () => {
    const wrapper = mountPage();
    await flushPromises();
    expect(wrapper.text()).toContain("hunt.goals-empty");
    await wrapper.findAll('[data-test="hunt-pin"]')[0]!.trigger("click");
    expect(JSON.parse(huntGoals.value)).toEqual([
      { rom_id: 2, target: "master" },
    ]);
    expect(wrapper.findAll(".r-hunt__goal")).toHaveLength(1);
    await wrapper.findAll('[data-test="hunt-pin"]')[0]!.trigger("click");
    expect(huntGoals.value).toBe("");
  });

  it("suggests one game with Pick for me", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const wrapper = mountPage();
    await flushPromises();
    await wrapper.get('[data-test="hunt-pick"]').trigger("click");
    const card = wrapper.get('[data-test="hunt-pick-card"]');
    expect(card.text()).toContain("Nearly");
  });

  it("asks to link RetroAchievements but still lists sets to start", async () => {
    get.mockResolvedValue(
      planner({ ra_username: null, synced: false, started: [] }),
    );
    const wrapper = mountPage();
    await flushPromises();
    expect(wrapper.find(".alert").text()).toContain("hunt.unlinked-text");
    expect(wrapper.find(".empty").text()).toBe("hunt.empty-unlinked");
    await wrapper.get('.seg-item[data-id="new"]').trigger("click");
    expect(rowNames(wrapper)).toEqual(["Fresh"]);
  });

  it("shows the error with a retry", async () => {
    get.mockRejectedValueOnce(new Error("boom"));
    const wrapper = mountPage();
    await flushPromises();
    expect(wrapper.find(".r-hunt__error").text()).toContain("boom");
    get.mockResolvedValue(planner());
    await wrapper.get(".r-hunt__error button").trigger("click");
    await flushPromises();
    expect(rowNames(wrapper)).toEqual(["Nearly", "Half"]);
  });

  it("counts only hardcore unlocks in Hardcore mode", async () => {
    const wrapper = mountPage();
    await flushPromises();
    await wrapper.get('.seg-item[data-id="hardcore"]').trigger("click");
    // Nearly was beaten in softcore only: 0 hardcore unlocks, no award.
    expect(rowNames(wrapper)).toEqual(["Half", "Nearly"]);
    const stats = wrapper.findAll(".r-hunt__stat-value").map((s) => s.text());
    expect(stats).toEqual(["2", "0", "1", "1"]);
    await wrapper.get('.seg-item[data-id="casual"]').trigger("click");
    expect(rowNames(wrapper)).toEqual(["Nearly", "Half"]);
  });
});
