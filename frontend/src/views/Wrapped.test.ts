import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RButton, RSelect } from "@/lib";
import wrappedApi, { type Wrapped } from "@/services/api/wrapped";
import storeAuth from "@/stores/auth";
import { userFixture } from "@/utils/user.fixtures";
import WrappedView from "./Wrapped.vue";

vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/services/api/wrapped", () => ({
  default: { getWrapped: vi.fn() },
}));
vi.mock("@vueuse/core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@vueuse/core")>();
  const { computed, toValue } = await import("vue");
  return {
    ...original,
    useObjectUrl: (source: import("vue").MaybeRefOrGetter<Blob | undefined>) =>
      computed(() => (toValue(source) ? "blob:mock-stats" : undefined)),
  };
});

const year = new Date().getUTCFullYear();

function report(month: number, games = 1): Wrapped {
  return {
    year,
    month,
    years: [year],
    total_ms: games * 3600000,
    sessions: games,
    games,
    days_played: games,
    best_streak: games,
    current_streak: games,
    avg_session_ms: games ? 3600000 : 0,
    longest_session: null,
    top_games: [],
    top_platforms: [],
    weekday_ms: [],
    month_ms: [],
    hour_ms: [],
    daily_ms: [],
  };
}

function setup() {
  const pinia = createPinia();
  const auth = storeAuth(pinia);
  auth.setCurrentUser(userFixture({ id: 1, oauth_scopes: ["roms.user.read"] }));
  const wrapper = shallowMount(WrappedView, {
    global: { plugins: [pinia], renderStubDefaultSlot: true },
  });
  return { auth, wrapper };
}

beforeEach(() => {
  vi.mocked(wrappedApi.getWrapped).mockReset();
});

describe("Wrapped export", () => {
  it("exports only the latest selected period", async () => {
    let resolveOld!: (value: Wrapped) => void;
    vi.mocked(wrappedApi.getWrapped)
      .mockResolvedValueOnce(report(0))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockResolvedValueOnce(report(2, 2));
    const { wrapper } = setup();
    await flushPromises();
    const button = wrapper.findComponent(RButton);
    expect(button.props("download")).toBe(`romking-stats-${year}.csv`);
    expect(button.props("disabled")).toBe(false);

    const month = wrapper.findAllComponents(RSelect)[1]!;
    month.vm.$emit("update:modelValue", 1);
    await flushPromises();
    expect(button.props("disabled")).toBe(true);

    month.vm.$emit("update:modelValue", 2);
    await flushPromises();
    expect(button.props("download")).toBe(`romking-stats-${year}-02.csv`);
    expect(button.props("disabled")).toBe(false);

    resolveOld(report(1, 5));
    await flushPromises();
    expect(button.props("download")).toBe(`romking-stats-${year}-02.csv`);
    expect(button.props("disabled")).toBe(false);
    wrapper.unmount();
  });

  it("clears an outstanding export after the account changes", async () => {
    let resolveOld!: (value: Wrapped) => void;
    vi.mocked(wrappedApi.getWrapped).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    const { auth, wrapper } = setup();
    auth.setCurrentUser(userFixture({ id: 2, oauth_scopes: [] }));
    resolveOld(report(0));
    await flushPromises();
    expect(wrapper.findComponent(RButton).props("disabled")).toBe(true);
    expect(wrapper.findComponent(RButton).props("download")).toBeUndefined();
    expect(wrappedApi.getWrapped).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("allows an empty loaded report but disables export after an error", async () => {
    vi.mocked(wrappedApi.getWrapped)
      .mockResolvedValueOnce(report(0, 0))
      .mockRejectedValueOnce(new Error("unavailable"));
    const { wrapper } = setup();
    await flushPromises();
    expect(wrapper.findComponent(RButton).props("disabled")).toBe(false);
    wrapper.findAllComponents(RSelect)[1]!.vm.$emit("update:modelValue", 1);
    await flushPromises();
    expect(wrapper.findComponent(RButton).props("disabled")).toBe(true);
    wrapper.unmount();
  });
});
