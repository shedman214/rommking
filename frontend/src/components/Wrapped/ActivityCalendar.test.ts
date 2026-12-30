import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import ActivityCalendar from "./ActivityCalendar.vue";

const label = (d: Date, ms: number) => `${d.toISOString().slice(0, 10)}=${ms}`;

describe("ActivityCalendar", () => {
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
      },
    });
    const cells = w.vm.cells;
    // 1 Jan 2025 is a Wednesday: two padding cells (Mon, Tue).
    expect(cells.filter((c) => c.pad)).toHaveLength(2);
    expect(cells.filter((c) => !c.pad)).toHaveLength(365);
    expect(cells.find((c) => c.key === "2025-03-10")?.level).toBe(4);
    expect(cells.find((c) => c.key === "2025-01-01")?.level).toBe(1);
    expect(cells.find((c) => c.key === "2025-01-02")?.level).toBe(0);
    expect(w.find('[title="2025-03-10=4000"]').classes()).toContain(
      "r-cal__day--l4",
    );
  });

  it("shows a month as a grid with day numbers", () => {
    const w = mount(ActivityCalendar, {
      props: { year: 2024, month: 2, daily: [], label },
    });
    // February 2024 has 29 days and starts on a Thursday.
    expect(w.vm.cells.filter((c) => !c.pad)).toHaveLength(29);
    expect(w.vm.cells.filter((c) => c.pad)).toHaveLength(3);
    expect(w.classes()).toContain("r-cal--month");
    expect(w.text()).toContain("29");
  });

  it("opens a wide year strip scrolled to the end of a past year", async () => {
    const w = mount(ActivityCalendar, {
      props: { year: 2020, month: 0, daily: [], label },
      attachTo: document.body,
    });
    const grid = w.find(".r-cal__grid").element as HTMLElement;
    Object.defineProperty(grid, "scrollWidth", { value: 800 });
    Object.defineProperty(grid, "clientWidth", { value: 300 });
    Object.defineProperty(grid, "scrollLeft", { value: 0, writable: true });
    await w.vm.showRecent();
    expect(grid.scrollLeft).toBe(800);
    w.unmount();
  });
});
