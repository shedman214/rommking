import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import BacklogDialog from "./BacklogDialog.vue";
import { backlogWeek } from "./backlog";

const { getRoms, push } = vi.hoisted(() => ({
  getRoms: vi.fn(),
  push: vi.fn(),
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    t: (key: string) => key,
    n: (value: number) => String(value),
  }),
}));
vi.mock("vue-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom", LAUNCH: "launch" },
}));
vi.mock("@/stores/auth", () => ({
  default: () => ({ user: { id: 1 }, scopes: ["roms.read", "roms.user.read"] }),
}));
vi.mock("@/services/api/rom", () => ({
  default: { getRoms },
  hasVerifiedRetroAchievements: () => false,
}));
vi.mock("@/composables/useWantToPlay", () => ({
  isRomUserForAccount: (user: { user_id: number }, account: number) =>
    user.user_id === account,
}));

const game = romFixture({
  id: 1,
  name: "Queued game",
  has_file_on_disk: true,
  rom_user: romUserFixture({ wishlist: true }),
});
const candidate = romFixture({
  id: 2,
  name: "Candidate game",
  has_file_on_disk: true,
  rom_user: romUserFixture({ rom_id: 2, wishlist: true }),
});

function mountDialog() {
  return mount(BacklogDialog, {
    props: {
      modelValue: true,
      entries: [{ id: 1, week: null }],
      account: 1,
      roms: [game],
      loading: false,
      failed: false,
    },
    global: {
      stubs: {
        RDialog: { template: "<div><slot name='content' /></div>" },
        RTextField: true,
        RButton: { template: "<button><slot /></button>" },
        RIcon: true,
        GameCover: true,
        RouterLink: { template: "<a><slot /></a>" },
      },
    },
  });
}

beforeEach(() => {
  getRoms.mockReset();
  push.mockReset();
  getRoms.mockResolvedValue({ data: { items: [candidate], total: 1 } });
});

describe("BacklogDialog", () => {
  it("adds a wanted game without writing to its metadata or wishlist", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    expect(wrapper.text()).toContain("Candidate game");
    await wrapper.get('[aria-label="common.add"]').trigger("click");
    expect(wrapper.emitted("update:entries")?.[0]).toEqual([
      [
        { id: 1, week: null },
        { id: 2, week: null },
      ],
    ]);
    expect(getRoms).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("plans a week and uses the existing launch route on Play", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    await wrapper.get('[aria-label="home.backlog-this-week"]').trigger("click");
    expect(wrapper.emitted("update:entries")?.[0]).toEqual([
      [{ id: 1, week: backlogWeek() }],
    ]);
    await wrapper.get('[aria-label="rom.play"]').trigger("click");
    expect(push).toHaveBeenCalledWith({ name: "launch", params: { rom: 1 } });
    wrapper.unmount();
  });

  it("does not show old wishlist results on a failed filter request", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    getRoms.mockRejectedValue(new Error("offline"));
    const filter = wrapper
      .findAll("button")
      .find((button) => button.text() === "home.cinema-order-achievements")!;
    await filter.trigger("click");
    await flushPromises();
    expect(wrapper.text()).not.toContain("Candidate game");
    expect(wrapper.text()).toContain("home.backlog-error");
    wrapper.unmount();
  });
});
