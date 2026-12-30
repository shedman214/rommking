import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import type { CompatibilitySchema } from "@/__generated__";
import { provideGameCompatibility, useGameCompatibility } from "./index";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ default: { get } }));

const answer: CompatibilitySchema = {
  achievements: "supported",
  bios: "missing",
  last_launch: null,
};

it("shares one request and ignores a superseded game result", async () => {
  const id = ref(1);
  let finish!: (value: { data: CompatibilitySchema }) => void;
  get.mockReset().mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  get.mockResolvedValue({ data: { ...answer, bios: "ok" } });
  const child = defineComponent({
    setup() {
      const { state } = useGameCompatibility(() => id.value);
      return () => h("span", state.value?.bios ?? "unknown");
    },
  });
  const wrapper = mount(
    defineComponent({
      setup() {
        provideGameCompatibility(() => id.value);
        return () => h("div", [h(child), h(child)]);
      },
    }),
  );
  expect(get).toHaveBeenCalledTimes(1);
  const signal = get.mock.calls[0]![1].signal as AbortSignal;
  id.value = 2;
  await flushPromises();
  expect(signal.aborted).toBe(true);
  expect(get).toHaveBeenCalledTimes(2);
  expect(wrapper.text()).toBe("okok");
  finish({ data: answer });
  await flushPromises();
  expect(wrapper.text()).toBe("okok");
});

describe("game compatibility", () => {
  it("clears the check when a refresh fails", async () => {
    get.mockReset().mockResolvedValueOnce({ data: answer });
    get.mockRejectedValueOnce(new Error("Offline"));
    const wrapper = mount(
      defineComponent({
        setup() {
          const { state, refresh } = useGameCompatibility(() => 7);
          return () =>
            h("button", { onClick: refresh }, state.value?.bios ?? "unknown");
        },
      }),
    );
    await flushPromises();
    expect(wrapper.text()).toBe("missing");
    await wrapper.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toBe("unknown");
  });
});
