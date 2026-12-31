import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MetadataChange,
  MetadataSuggestion,
} from "@/services/api/metadataManager";
import MetadataBackup from "./MetadataBackup.vue";
import MetadataHistory from "./MetadataHistory.vue";
import MetadataSuggestions from "./MetadataSuggestions.vue";

const api = vi.hoisted(() => ({
  history: vi.fn(),
  undo: vi.fn(),
  suggestions: vi.fn(),
  applySuggestions: vi.fn(),
  exportBackup: vi.fn(),
  importBackup: vi.fn(),
}));
const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const confirm = vi.hoisted(() => vi.fn());

vi.mock("vue-i18n");
vi.mock("@/services/api/metadataManager", async (original) => ({
  ...(await original<typeof import("@/services/api/metadataManager")>()),
  default: api,
}));
vi.mock("@/composables/useSnackbar", () => ({ useSnackbar: () => snackbar }));
vi.mock("@/composables/useConfirm", () => ({ useConfirm: () => confirm }));
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));

const stubs = {
  RButton: {
    props: ["disabled"],
    emits: ["click"],
    template:
      '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  RCheckbox: {
    props: ["label", "modelValue"],
    emits: ["update:modelValue"],
    template:
      '<label><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />{{ label }}</label>',
  },
  RSelect: true,
  RIcon: true,
  RSpinner: true,
  RouterLink: RouterLinkStub,
};

function change(overrides: Partial<MetadataChange> = {}): MetadataChange {
  return {
    id: 7,
    occurred_at: "2026-12-31T12:00:00Z",
    actor_name: "admin",
    rom_id: 3,
    rom_name: "Pocket Quest",
    fields: ["genres"],
    before: { genres: ["Sports"] },
    after: { genres: ["Racing"] },
    source: "edit",
    undo_of: null,
    truncated: false,
    undone: false,
    ...overrides,
  };
}

function button(wrapper: ReturnType<typeof mount>, text: string) {
  const found = wrapper.findAll("button").find((b) => b.text() === text);
  if (!found) throw Error(`No button ${text}`);
  return found;
}

describe("Metadata history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists changes with before and after, and undoes one", async () => {
    api.history.mockResolvedValue([
      change(),
      change({ id: 6, undone: true }),
      change({ id: 5, truncated: true, before: null, after: null }),
    ]);
    api.undo.mockResolvedValue({ rom_id: 3, fields: ["genres"] });
    const wrapper = mount(MetadataHistory, { global: { stubs } });
    await flushPromises();

    expect(wrapper.text()).toContain("Pocket Quest");
    expect(wrapper.text()).toContain("Sports");
    expect(wrapper.text()).toContain("Racing");
    expect(wrapper.text()).toContain("settings.metadata-history-undone");
    expect(wrapper.text()).toContain("settings.metadata-history-too-large");
    // Only the change that is neither undone nor too large offers Undo.
    const undoButtons = wrapper
      .findAll("button")
      .filter((b) => b.text() === "settings.metadata-history-undo");
    expect(undoButtons).toHaveLength(1);

    await undoButtons[0]!.trigger("click");
    await flushPromises();
    expect(api.undo).toHaveBeenCalledWith(7);
    expect(snackbar.success).toHaveBeenCalled();
    expect(wrapper.emitted("changed")).toHaveLength(1);
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it("shows the server's reason when undo is refused", async () => {
    api.history.mockResolvedValue([change()]);
    api.undo.mockRejectedValue(new Error("Changed again since: genres"));
    const wrapper = mount(MetadataHistory, { global: { stubs } });
    await flushPromises();
    await button(wrapper, "settings.metadata-history-undo").trigger("click");
    await flushPromises();
    expect(snackbar.error).toHaveBeenCalledWith("Changed again since: genres");
    expect(wrapper.emitted("changed")).toBeUndefined();
  });
});

describe("Metadata suggestions", () => {
  const suggestion = (id: number): MetadataSuggestion => ({
    id,
    name: `Game ${id}`,
    platform: "NES",
    field: "genres",
    values: ["Platform"],
    reason: id === 1 ? "same-game" : "series",
    donor: "Game 0",
    donor_platform: "SNES",
    donors: 1,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    api.suggestions.mockResolvedValue({
      field: "genres",
      count: 2,
      items: [suggestion(1), suggestion(2)],
    });
    api.applySuggestions.mockResolvedValue({ saved: 1, skipped: 0 });
  });

  it("explains where each suggestion comes from and applies one", async () => {
    const wrapper = mount(MetadataSuggestions, { global: { stubs } });
    await flushPromises();
    expect(api.suggestions).toHaveBeenCalledWith("genres");
    expect(wrapper.text()).toContain(
      'settings.metadata-suggestions-same-game:{"platform":"SNES"}',
    );
    expect(wrapper.text()).toContain(
      'settings.metadata-suggestions-series:{"game":"Game 0"}',
    );

    await wrapper
      .findAll("button")
      .filter((b) => b.text() === "common.apply")[1]!
      .trigger("click");
    await flushPromises();
    expect(api.applySuggestions).toHaveBeenCalledWith([
      { rom_id: 2, field: "genres", values: ["Platform"] },
    ]);
    expect(wrapper.emitted("changed")).toHaveLength(1);
  });

  it("applies the selected suggestions together", async () => {
    const wrapper = mount(MetadataSuggestions, { global: { stubs } });
    await flushPromises();
    const applySelected = button(
      wrapper,
      "settings.metadata-suggestions-apply-selected",
    );
    expect(applySelected.attributes("disabled")).toBeDefined();
    await button(wrapper, "gallery.selection-select-all").trigger("click");
    await applySelected.trigger("click");
    await flushPromises();
    expect(api.applySuggestions).toHaveBeenCalledWith([
      { rom_id: 1, field: "genres", values: ["Platform"] },
      { rom_id: 2, field: "genres", values: ["Platform"] },
    ]);
  });
});

describe("Metadata backup", () => {
  const backup = {
    format: "romking-metadata",
    version: 1,
    games: [
      {
        platform_slug: "nes",
        fs_name: "a.nes",
        manual_metadata: { genres: ["Sports"] },
      },
    ],
  };
  const preview = {
    games: 1,
    matched: 1,
    changed: 1,
    unchanged: 0,
    unmatched: 0,
    invalid: 0,
    applied: 0,
    items: [{ id: 1, name: "Game 1", platform: "NES", fields: ["genres"] }],
    unmatched_names: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function choose(wrapper: ReturnType<typeof mount>, text: string) {
    const input = wrapper.find('input[type="file"]');
    const file = new File([text], "backup.json", { type: "application/json" });
    Object.defineProperty(input.element, "files", {
      value: [file],
      configurable: true,
    });
    await input.trigger("change");
    await flushPromises();
  }

  it("previews an import before applying it", async () => {
    api.importBackup
      .mockResolvedValueOnce(preview)
      .mockResolvedValueOnce({ ...preview, applied: 1 });
    confirm.mockResolvedValue(true);
    const wrapper = mount(MetadataBackup, { global: { stubs } });
    await choose(wrapper, JSON.stringify(backup));

    expect(api.importBackup).toHaveBeenCalledWith(backup, false);
    expect(wrapper.text()).toContain("Game 1");

    await button(wrapper, "settings.metadata-backup-apply").trigger("click");
    await flushPromises();
    expect(confirm).toHaveBeenCalled();
    expect(api.importBackup).toHaveBeenLastCalledWith(backup, true);
    expect(wrapper.emitted("changed")).toHaveLength(1);
  });

  it("refuses a file that isn't a backup", async () => {
    const wrapper = mount(MetadataBackup, { global: { stubs } });
    await choose(wrapper, JSON.stringify({ hello: "world" }));
    expect(api.importBackup).not.toHaveBeenCalled();
    expect(snackbar.error).toHaveBeenCalledWith(
      "settings.metadata-backup-invalid",
    );
    await choose(wrapper, "not json");
    expect(snackbar.error).toHaveBeenLastCalledWith(
      "settings.metadata-backup-invalid",
    );
  });
});
