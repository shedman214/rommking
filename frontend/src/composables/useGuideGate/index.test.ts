import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import storeAuth from "@/stores/auth";
import { userFixture } from "@/utils/user.fixtures";
import { useGuideGate } from "./index";

const guideAcknowledged = ref(false);
vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({ guideAcknowledged }),
}));

describe("useGuideGate", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    guideAcknowledged.value = false;
    Object.defineProperty(navigator, "webdriver", {
      value: false,
      configurable: true,
    });
  });

  it("holds a signed-in user who hasn't confirmed the guide", () => {
    storeAuth().setCurrentUser(userFixture({ ui_settings: {} }));
    expect(useGuideGate().mustReadGuide.value).toBe(true);
  });

  it("lets through a user whose account says they read it", () => {
    storeAuth().setCurrentUser(
      userFixture({ ui_settings: { guideAcknowledged: true } }),
    );
    expect(useGuideGate().mustReadGuide.value).toBe(false);
  });

  it("acknowledging releases the user straight away", () => {
    storeAuth().setCurrentUser(userFixture({ ui_settings: {} }));
    const gate = useGuideGate();
    gate.acknowledge();
    expect(guideAcknowledged.value).toBe(true);
    expect(gate.mustReadGuide.value).toBe(false);
  });

  it("never holds someone who isn't signed in", () => {
    expect(useGuideGate().mustReadGuide.value).toBe(false);
  });
});
