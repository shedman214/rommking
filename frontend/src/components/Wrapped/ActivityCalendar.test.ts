import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActivityCalendar from "./ActivityCalendar.vue";

const { xs } = await vi.hoisted(async () => {
  const { ref } = await import("vue");
  return { xs: ref(false) };
});
vi.mock("@/lib", () => ({
  RButton: { template: "<button><slot /></button>" },
}));
vi.mock("@/utils/autofocus", () => ({ focusFromInput: vi.fn() }));
vi.mock("@/composables/useBreakpoint", () => ({
  useBreakpoint: () => ({ xs }),
}));

const label = (d: Date, ms: number) => `${d.toISOString().slice(0, 10)}=${ms}`;
const labels = {
  selected: "Selected day",
  today: "Today",
  busiest: "Busiest day",
  average: "Average active day",
};
const formatDuration = (ms: number) => String(ms);

describe("ActivityCalendar", () => {
  afterEach(() => {
    xs.value = false;
    vi.useRealTimers();
  });
  it("lays out a whole year with Monday padding and shades played days", () => {
    const w = mount(ActivityCalendar, {
      props: {
        year: 2025,
        month: 0,
        daily: [
          { date: "2025-01-01", ms: 1000 },
          { date: "2025-03-10", ms: 4000 },
        ],
        label,
        labels,
        formatDuration,
      },
    });
    const cells = w.vm.cells;
    // 1 Jan 2025 is a Wednesday: two padding cells (Mon, Tue).
    expect(cells.filter((c) => c.pad)).toHaveLength(2);
    expect(cells.filter((c) => !c.pad)).toHaveLength(365);
    expect(cells.find((c) => c.key === "2025-03-10")?.level).toBe(4);
    expect(cells.find((c) => c.key === "2025-01-01")?.level).toBe(1);
    expect(cells.find((c) => c.key === "2025-01-02")?.level).toBe(0);
    expect(w.get(".r-cal__average").text()).toContain("2500");
    expect(w.find('[title="2025-03-10=4000"]').classes()).toContain(
      "r-cal__day--l4",
    );
  });

  it("selects a day on tap and keeps a single calendar tab stop", async () => {
    const w = mount(ActivityCalendar, {
      props: {
        year: 2025,
        month: 3,
        daily: [{ date: "2025-03-10", ms: 4000 }],
        label,
        labels,
        formatDuration,
      },
    });
    await w.get('[data-date="2025-03-11"]').trigger("click");
    expect(w.get('[role="status"]').text()).toContain("2025-03-11=0");
    expect(w.get('[data-date="2025-03-11"]').attributes("aria-pressed")).toBe(
      "true",
    );
    expect(w.findAll('.r-cal__grid [tabindex="0"]')).toHaveLength(1);
    await w.get('[data-date="2025-03-11"]').trigger("keydown", {
      key: "ArrowRight",
    });
    expect(w.get('[role="status"]').text()).toContain("2025-03-12=0");
    await w
      .findAll(".r-cal__actions button")
      .find((button) => button.text() === labels.busiest)!
      .trigger("click");
    expect(w.get('[role="status"]').text()).toContain("2025-03-10=4000");
    w.unmount();
  });

  it("can jump to today and clears the selection when the period changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T01:00:00Z"));
    const w = mount(ActivityCalendar, {
      props: {
        year: 2026,
        month: 12,
        daily: [{ date: "2026-12-15", ms: 8000 }],
        label,
        labels,
        formatDuration,
      },
    });
    await w.get('[data-date="2026-12-15"]').trigger("click");
    await w
      .findAll(".r-cal__actions button")
      .find((button) => button.text() === labels.today)!
      .trigger("click");
    expect(w.get('[role="status"]').text()).toContain("2026-12-29=0");
    await w.setProps({ year: 2025 });
    expect(w.get('[role="status"]').text()).toContain("2025-12-01=0");
    expect(w.findAll(".r-cal__actions button")).toHaveLength(0);
    w.unmount();
  });

  it("shows a month as a grid with day numbers", () => {
    const w = mount(ActivityCalendar, {
      props: { year: 2024, month: 2, daily: [], label, labels, formatDuration },
    });
    // February 2024 has 29 days and starts on a Thursday.
    expect(w.vm.cells.filter((c) => !c.pad)).toHaveLength(29);
    expect(w.vm.cells.filter((c) => c.pad)).toHaveLength(3);
    expect(w.classes()).toContain("r-cal--month");
    expect(w.text()).toContain("29");
  });
});

describe("mobile year calendar positioning", () => {
  afterEach(() => {
    xs.value = false;
    vi.useRealTimers();
  });

  it("centers the current UTC date on mount and leaves other years at the start", async () => {
    xs.value = true;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T01:00:00Z"));
    const scroll = vi.spyOn(Element.prototype, "scrollLeft", "set");
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return this.getAttribute("data-date") === "2026-12-29"
          ? new DOMRect(700, 0, 12, 12)
          : new DOMRect(0, 0, 320, 84);
      },
    );
    const w = mount(ActivityCalendar, {
      props: { year: 2026, month: 0, daily: [], label, labels, formatDuration },
    });
    expect(scroll).toHaveBeenCalledWith(546);

    scroll.mockClear();
    await w.setProps({ year: 2025 });
    expect(scroll).toHaveBeenCalledWith(0);

    scroll.mockClear();
    await w.setProps({ year: 2026, month: 12 });
    expect(scroll).not.toHaveBeenCalled();
    w.unmount();
  });

  it("does not auto-scroll desktop or react to ordinary activity updates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T01:00:00Z"));
    const scroll = vi.spyOn(Element.prototype, "scrollLeft", "set");
    const w = mount(ActivityCalendar, {
      props: { year: 2026, month: 0, daily: [], label, labels, formatDuration },
    });
    expect(scroll).not.toHaveBeenCalled();
    xs.value = true;
    await w.vm.$nextTick();
    scroll.mockClear();
    await w.setProps({ daily: [{ date: "2026-12-29", ms: 1000 }] });
    expect(scroll).not.toHaveBeenCalled();
    w.unmount();
  });
});
