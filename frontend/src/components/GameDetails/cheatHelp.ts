// rommking: explain a cheat in plain words: what it does, how to turn it on
// and which buttons trigger it. Cheat names from libretro and GameShark lists
// are short ("Infinite HP", "Walk Through Walls (Hold B)"), so the effect is
// read from common wording; a description the player wrote always wins.

export type ButtonKind = "dpad" | "face" | "shoulder" | "system";

export interface CheatButton {
  /** Stable id, like `up`, `a` or `triangle`. */
  id: string;
  /** What is printed on the chip: an arrow, a letter or a PlayStation shape. */
  label: string;
  /** Spoken name, for screen readers and tooltips. */
  name: string;
  kind: ButtonKind;
}

export interface CheatHelp {
  /**
   * What the cheat does, in one sentence. Null when the cheat's own name
   * already says it, so the vault doesn't just repeat the name.
   */
  what: string | null;
  /** True when `what` was worked out from the name, not written by a player. */
  guessed: boolean;
  /** Button presses, in order; each inner list is pressed together. */
  combos: CheatButton[][];
  /** "hold" when the buttons must stay down while the effect is wanted. */
  press: "press" | "hold";
  /** How to pick a value, for codes that choose an item, a Pokemon or a level. */
  valueHint: string | null;
  /** The code with the value digits marked, when they could be found. */
  valueDigits: { before: string; value: string; after: string } | null;
  /** A warning worth reading first, like saving before walking through walls. */
  caution: string | null;
  /** A note from the cheat's name, like "(Switch off before the boss)". */
  tip: string | null;
}

interface Rule {
  test: RegExp;
  what: string;
  caution?: string;
}

// First match wins, so the narrow wording comes before the broad.
const RULES: Rule[] = [
  {
    test: /walk\s*through\s*walls|no\s*clip|pass\s*through/,
    what: "Walk through walls, trees and people.",
    caution:
      "Save first. Turn it off before going through doors or into buildings, or the game can get stuck.",
  },
  {
    test: /moon\s*jump|super\s*jump|high\s*jump|infinite\s*jump/,
    what: "Jump much higher, or keep rising while the jump button is held.",
  },
  {
    test: /one\s*hit|1\s*hit|instant\s*kill|kill\s*in\s*one/,
    what: "Enemies go down in one hit.",
  },
  {
    test: /invinc|invuln|god\s*mode|no\s*damage|never\s*die|can'?t\s*die/,
    what: "Enemies, hazards and falls can't hurt you.",
  },
  {
    test: /(infinite|unlimited|max|full|always)\s*(hp|health|life|energy|hearts?)(?!\s*up)|(hp|health|energy)\s*(never|always)/,
    what: "Your health stays full all the time.",
  },
  {
    test: /(infinite|unlimited|max|99)\s*lives|lives\s*(never|stay)/,
    what: "You never run out of lives.",
  },
  {
    test: /(infinite|unlimited|max)\s*(pp)\b|\bpp\b.*(never|infinite)/,
    what: "Moves never run out of PP.",
  },
  {
    test: /(infinite|unlimited|max|full)\s*(mp|magic|mana)/,
    what: "Your magic never runs out.",
  },
  {
    test: /(infinite|unlimited|max|full)\s*(ammo|bullets|arrows|bombs|missiles|shots)/,
    what: "Your ammo never runs out.",
  },
  {
    test: /(infinite|unlimited|max|99)\s*(money|cash|gold|coins?|rupees?|rings?|gil|zenny|dollars|credits|points|bells)|(money|cash|gold|coins?|rupees?|rings?|gil)\s*(modifier|max)/,
    what: "Your money stays at the maximum, so everything is affordable.",
  },
  {
    test: /(infinite|unlimited|max|99)\s*(items?|potions?)|item\s*quantity|(items?|potions?)\s*never/,
    what: "Items don't run out when you use them.",
  },
  {
    test: /(catch|capture)\s*(rate|any|all|100)|master\s*ball|always\s*catch/,
    what: "Every Poke Ball catches the Pokemon on the first throw.",
  },
  {
    test: /wild\s*pok[eé]mon|encounter\s*modifier|wild\s*monster/,
    what: "Chooses which wild Pokemon appears when you walk in grass or caves.",
  },
  {
    test: /no\s*(random\s*)?(battles?|encounters?)|encounters?\s*off/,
    what: "No random battles while you walk around.",
  },
  {
    test: /(store|shop|mart)\s*(item\s*)?modifier|buy\s*item/,
    what: "Changes what the shop sells in that slot, so you can buy items you normally can't.",
  },
  {
    test: /item\s*modifier|items?\s*slot|bag\s*slot|get\s*item/,
    what: "Puts the item you choose into that bag slot.",
  },
  {
    test: /attack\s*multiple|multi\s*hit|hit\s*multiple/,
    what: "Your attacks hit several times in a row.",
  },
  {
    test: /max\s*(level|lvl)|level\s*(100|99|up|modifier)|instant\s*level/,
    what: "Levels shoot up, up to the game's maximum.",
  },
  {
    test: /(max|infinite|quick|fast|\dx)\s*(exp|xp|experience)|exp(erience)?\s*(modifier|multiplier|boost)/,
    what: "You earn experience much faster.",
  },
  {
    test: /max\s*(stats?|attack|defen[cs]e|speed|strength|power)|(stats?|strength|power)\s*(max|modifier)/,
    what: "Stats are set to their maximum.",
  },
  {
    test: /(all|every)\s*(items?|weapons?|equipment|badges?|keys?|tms?|hms?|cards?|upgrades?)/,
    what: "Gives you all of them right away.",
  },
  {
    test: /(unlock|have|open)\s*(all|every)|all\s*(levels?|stages?|characters?|cars?|tracks?|courses?|modes?)\s*(unlocked|open)?/,
    what: "Unlocks everything that is normally earned by playing.",
  },
  {
    test: /(stop|freeze|infinite|no|unlimited)\s*(the\s*)?(time|timer|clock)|timer\s*(stop|freeze)/,
    what: "The timer stops, so time never runs out.",
  },
  {
    test: /(super|fast|turbo|max)\s*(speed|run|walk)|walk\s*fast|run\s*fast|speed\s*(up|hack)/,
    what: "You move much faster.",
  },
  {
    test: /(music|sound|bgm|song)\s*(modifier|select|test|change)|buzz\s*music/,
    what: "Changes the background music.",
  },
  {
    test: /(advance|skip|go|warp)\w*\s*(you\s*)?(to\s*)?(the\s*)?next\s*(level|stage|round|area|world)|level\s*skip|skip\s*(level|stage)/,
    what: "Skips ahead to the next level or stage.",
  },
  {
    test: /same\s*character|same\s*fighter|mirror\s*match/,
    what: "Both players can pick the same character.",
  },
  {
    test: /(master|enable|must\s*be\s*on|activator|required)\b|\(m\)/,
    what: "A helper code the other cheats for this game need. Turn it on together with them.",
  },
  {
    test: /debug|test\s*mode|level\s*select|stage\s*select/,
    what: "Opens a hidden menu to jump to any level or test things.",
  },
];

const BUTTONS: Record<string, Omit<CheatButton, "id">> = {
  up: { label: "↑", name: "Up", kind: "dpad" },
  down: { label: "↓", name: "Down", kind: "dpad" },
  left: { label: "←", name: "Left", kind: "dpad" },
  right: { label: "→", name: "Right", kind: "dpad" },
  a: { label: "A", name: "A", kind: "face" },
  b: { label: "B", name: "B", kind: "face" },
  c: { label: "C", name: "C", kind: "face" },
  x: { label: "X", name: "X", kind: "face" },
  y: { label: "Y", name: "Y", kind: "face" },
  z: { label: "Z", name: "Z", kind: "shoulder" },
  l: { label: "L", name: "L", kind: "shoulder" },
  r: { label: "R", name: "R", kind: "shoulder" },
  l1: { label: "L1", name: "L1", kind: "shoulder" },
  l2: { label: "L2", name: "L2", kind: "shoulder" },
  l3: { label: "L3", name: "L3", kind: "shoulder" },
  r1: { label: "R1", name: "R1", kind: "shoulder" },
  r2: { label: "R2", name: "R2", kind: "shoulder" },
  r3: { label: "R3", name: "R3", kind: "shoulder" },
  triangle: { label: "△", name: "Triangle", kind: "face" },
  square: { label: "□", name: "Square", kind: "face" },
  circle: { label: "○", name: "Circle", kind: "face" },
  cross: { label: "✕", name: "Cross", kind: "face" },
  start: { label: "Start", name: "Start", kind: "system" },
  select: { label: "Select", name: "Select", kind: "system" },
  mode: { label: "Mode", name: "Mode", kind: "system" },
};

const ALIASES: Record<string, string> = {
  "d-up": "up",
  "d-down": "down",
  "d-left": "left",
  "d-right": "right",
  dup: "up",
  ddown: "down",
  dleft: "left",
  dright: "right",
  "△": "triangle",
  "□": "square",
  "○": "circle",
  o: "circle",
  "✕": "cross",
  "×": "cross",
  "^": "up",
  v: "down",
  "<": "left",
  ">": "right",
  "↑": "up",
  "↓": "down",
  "←": "left",
  "→": "right",
};

const BUTTON_WORD =
  "up|down|left|right|d-?(?:up|down|left|right)|a|b|c|x|y|z|l[123]?|r[123]?|triangle|square|circle|cross|start|select|mode|[△□○✕×↑↓←→]";

function toButton(word: string): CheatButton | null {
  const key = word.trim().toLowerCase();
  const id = ALIASES[key] ?? key;
  const button = BUTTONS[id];
  return button ? { id, ...button } : null;
}

/** "Select+Up, then A" → [[Select, Up], [A]]. Unknown words are dropped. */
export function parseButtons(text: string): CheatButton[][] {
  return text
    .split(/\s*(?:,|then|>>|;|→\s*then)\s*/i)
    .map((step) =>
      step
        .split(/\s*(?:\+|&|\band\b|\s)\s*/i)
        .map(toButton)
        .filter((b): b is CheatButton => b !== null),
    )
    .filter((combo) => combo.length > 0);
}

/** Buttons named in a cheat's title, like "(Hold B)" or "Press L+R". */
export function buttonsFromTitle(title: string): {
  combos: CheatButton[][];
  press: "press" | "hold";
} {
  const words = `(?:${BUTTON_WORD})(?:\\s*[+&]\\s*(?:${BUTTON_WORD}))*`;
  const phrase = new RegExp(
    `\\b(press|hold|push|tap)(?:ing)?\\s+(?:the\\s+)?(${words})(?![a-z])`,
    "i",
  );
  const match = title.match(phrase);
  if (match) {
    return {
      combos: parseButtons(match[2]!),
      press: /hold/i.test(match[1]!) ? "hold" : "press",
    };
  }
  // A bare combo in brackets: "Moon Jump [L+R]".
  const bracket = title.match(
    new RegExp(`[(\\[]\\s*(${words})\\s*[)\\]]`, "i"),
  );
  if (bracket && /[+&]/.test(bracket[1]!)) {
    return { combos: parseButtons(bracket[1]!), press: "press" };
  }
  return { combos: [], press: "press" };
}

const VALUE_WORDS =
  /modifier|select(or)?\b|\[slot|slot\s*\d|quantity|choose|pick|\bid\b|species|#\s*\d|xx|\?\?/i;

/**
 * Where the value sits in one code line, for the formats RomKing can read:
 * Game Boy GameShark (01VVAAAA) and 8+4 digit GameShark/Action Replay codes.
 */
function valueDigits(
  code: string,
): { before: string; value: string; after: string } | null {
  const first = code
    .split(/[+\n]/)[0]!
    .trim()
    .replace(/[\s:-]/g, "");
  if (/^[0-9a-f]{8}$/i.test(first) && /^[09][0-9a-f]/i.test(first)) {
    return {
      before: first.slice(0, 2),
      value: first.slice(2, 4),
      after: first.slice(4),
    };
  }
  const split = code
    .split(/[+\n]/)[0]!
    .trim()
    .match(/^([0-9a-f]{8})[\s:]+([0-9a-f]{4})$/i);
  if (split) {
    return { before: `${split[1]} `, value: split[2]!, after: "" };
  }
  return null;
}

export function explainCheat(input: {
  title: string;
  code: string;
  description?: string | null;
  buttons?: string | null;
}): CheatHelp {
  const title = input.title.trim();
  const lower = title.toLowerCase();
  const rule = RULES.find((r) => r.test.test(lower));
  const written = input.description?.trim() ?? "";

  const fromTitle = buttonsFromTitle(title);
  const ownButtons = input.buttons?.trim() ?? "";
  const combos = ownButtons ? parseButtons(ownButtons) : fromTitle.combos;
  const press =
    ownButtons && /\bhold\b/i.test(ownButtons) ? "hold" : fromTitle.press;

  const wantsValue = VALUE_WORDS.test(title);
  const digits = wantsValue ? valueDigits(input.code) : null;
  let valueHint: string | null = null;
  if (wantsValue) {
    valueHint = digits
      ? `Change the highlighted digits to the number of what you want (in hex, 00 to FF for two digits). Look the number up in a list for this game.`
      : "This code picks a value. Change the value part of the code to the number of what you want; a list for this game has the numbers.";
  }

  const { tip, partner } = notesFromTitle(title);
  return {
    what: written || rule?.what || partner || null,
    guessed: !written,
    combos,
    press,
    valueHint,
    valueDigits: digits,
    caution: rule?.caution ?? null,
    tip,
  };
}

const NOT_A_NOTE =
  /^(v?\d[\d.]*|rev\s*\w+|usa|us|eu|europe|japan|jp|world|[a-z]{2}(,\s*[a-z]{2})*|m|master|hold\b.*|press\b.*|[^a-z]*)$/i;

/**
 * Notes a cheat's name carries: a trailing "(Switch off before the boss)"
 * becomes a tip, and "Add to X code" says which other code it needs.
 */
function notesFromTitle(title: string): {
  tip: string | null;
  partner: string | null;
} {
  let tip: string | null = null;
  const note = title.match(/[([]([^()[\]]{3,})[)\]]?\s*$/);
  if (note) {
    const text = note[1]!.trim();
    if (!NOT_A_NOTE.test(text) && text.split(/\s+/).length >= 3) {
      tip = /[.!?]$/.test(text) ? text : `${text}.`;
    }
  }
  const add = title.match(
    /^(?:add|use)\s+(?:this\s+)?(?:to|with)\s+(?:the\s+)?(.+?)\s+codes?\b/i,
  );
  const partner = add
    ? `Works together with the ${add[1]} code: turn both on.`
    : null;
  return { tip, partner };
}

/**
 * The vault's codes as EmulatorJS's cheat list ([name, code] pairs), so they
 * show up unticked in the player's Cheats menu. Lines become libretro's `+`.
 */
export function playerCheatList(
  entries: { title: string; code: string; favorite?: boolean }[],
): [string, string][] {
  return [...entries]
    .filter((entry) => !/^https?:\/\//i.test(entry.code.trim()))
    .sort((a, b) => Number(b.favorite ?? false) - Number(a.favorite ?? false))
    .map((entry): [string, string] => [
      `${entry.favorite ? "★ " : ""}${entry.title}`,
      entry.code
        .trim()
        .split(/\s*\n\s*/)
        .filter(Boolean)
        .join("+"),
    ])
    .filter(([, code]) => code.length > 0);
}
