<script setup lang="ts">
// Guide (rommking): the illustrated "how to use RomKing" page, opened from
// the Guide tab in the main menu. Plain content with screenshots served from
// /rommking-guide/; each section has an anchor so it can be linked directly
// (e.g. /guide#together from a game's How to play card).
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useGuideGate } from "@/composables/useGuideGate";
import { RButton, RCheckbox } from "@/lib";

defineOptions({ inheritAttrs: false });

// First login: the user scrolls to the end, ticks the box and continues.
const router = useRouter();
const { mustReadGuide, acknowledge } = useGuideGate();
const reachedEnd = ref(false);
const confirmed = ref(false);
const endMarker = ref<HTMLElement | null>(null);
let observer: IntersectionObserver | null = null;
onMounted(() => {
  if (!endMarker.value || typeof IntersectionObserver === "undefined") {
    reachedEnd.value = true;
    return;
  }
  observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) reachedEnd.value = true;
  });
  observer.observe(endMarker.value);
});
onBeforeUnmount(() => observer?.disconnect());

function finish(): void {
  if (!confirmed.value) return;
  acknowledge();
  void router.push("/");
}

interface Section {
  id: string;
  emoji: string;
  title: string;
  blurb: string;
}

const SECTIONS: Section[] = [
  { id: "start", emoji: "👋", title: "Welcome", blurb: "What RomKing is" },
  {
    id: "cheat-vault",
    emoji: "🎮",
    title: "Cheat Vault",
    blurb: "Private codes, shared references and fair play",
  },
  {
    id: "achievements",
    emoji: "🏆",
    title: "RetroAchievements",
    blurb: "Unlocks, Softcore, Hardcore",
  },
  {
    id: "find",
    emoji: "🔎",
    title: "Finding games",
    blurb: "Home, platforms, search",
  },
  {
    id: "play",
    emoji: "▶️",
    title: "Playing a game",
    blurb: "Play, stream quality, exit",
  },
  {
    id: "steam-shortcuts",
    emoji: "🎮",
    title: "Steam shortcuts",
    blurb: "Add playable games to Steam on Windows",
  },
  {
    id: "requirements",
    emoji: "💻",
    title: "System requirements",
    blurb: "What your device needs",
  },
  {
    id: "controls",
    emoji: "🎮",
    title: "Controls",
    blurb: "Controllers, keyboard, touch",
  },
  {
    id: "saving",
    emoji: "💾",
    title: "Saving & continuing",
    blurb: "Saves and slots",
  },
  {
    id: "together",
    emoji: "👥",
    title: "Playing together",
    blurb: "One screen or online",
  },
  {
    id: "discs",
    emoji: "💿",
    title: "Multi-disc games",
    blurb: "Pick and swap discs",
  },
  {
    id: "hacks",
    emoji: "🔧",
    title: "ROM hacks",
    blurb: "Fan-made versions of games",
  },
  {
    id: "manuals",
    emoji: "📖",
    title: "Manuals & walkthroughs",
    blurb: "Read while you play",
  },
  {
    id: "home-layouts",
    emoji: "🎬",
    title: "Home screen & Cinema Mode",
    blurb: "Layouts and the rotating banner",
  },
  {
    id: "look",
    emoji: "🖼️",
    title: "Borders & CRT look",
    blurb: "Frames and old-TV look",
  },
  {
    id: "memories",
    emoji: "📸",
    title: "Memories",
    blurb: "Your screenshots in one place",
  },
  { id: "music", emoji: "🎵", title: "Theme music", blurb: "Game page music" },
  {
    id: "phone",
    emoji: "📱",
    title: "Phones & tablets",
    blurb: "QR codes and touch tips",
  },
  {
    id: "offline",
    emoji: "📥",
    title: "Offline play",
    blurb: "Download games, play anywhere",
  },
  {
    id: "help",
    emoji: "🛟",
    title: "Something not working?",
    blurb: "Quick fixes",
  },
];

const img = (name: string) => `/rommking-guide/${name}.webp`;
</script>

<template>
  <div class="r-guide">
    <header class="r-guide__hero">
      <p class="r-guide__eyebrow">📖 RomKing guide</p>
      <h1 class="r-guide__title">How to use RomKing</h1>
      <p class="r-guide__lead">
        Everything you need to find a game, play it on any screen, save your
        progress and play with family and friends.
      </p>
      <ol class="r-guide__quick" aria-label="Quick start">
        <li>
          <span class="r-guide__quick-emoji" aria-hidden="true">🔎</span>
          <b>Find a game</b>
          <span>Browse Home or Platforms, or search by name.</span>
        </li>
        <li>
          <span class="r-guide__quick-emoji" aria-hidden="true">▶️</span>
          <b>Press Play</b>
          <span>Use a controller, the keyboard or the on-screen buttons.</span>
        </li>
        <li>
          <span class="r-guide__quick-emoji" aria-hidden="true">💾</span>
          <b>Your progress is saved</b>
          <span>Press Play again any time to pick up where you left off.</span>
        </li>
      </ol>
      <nav id="contents" class="r-guide__toc" aria-labelledby="guide-contents">
        <h2 id="guide-contents" class="r-guide__toc-title">
          <span aria-hidden="true">📑</span> Contents
        </h2>
        <ol class="r-guide__toc-list">
          <li v-for="s in SECTIONS" :key="s.id">
            <a :href="`#${s.id}`" class="r-guide__toc-link">
              <span class="r-guide__toc-emoji" aria-hidden="true">{{
                s.emoji
              }}</span>
              <span class="r-guide__toc-text">
                <b>{{ s.title }}</b>
                <span>{{ s.blurb }}</span>
              </span>
            </a>
          </li>
        </ol>
      </nav>
    </header>

    <section id="start" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">👋</span> Welcome</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        RomKing is your family's retro game library: thousands of classic games
        from Nintendo, PlayStation, Sega and more, ready to play in your browser
        on a computer, TV, phone or tablet. No downloads, no setup.
      </p>
      <figure>
        <img :src="img('home')" alt="RomKing home page" loading="lazy" />
        <figcaption>
          The Home page: a random pick, anniversaries, your recent achievements,
          and <b>Continue playing</b> to jump back in.
        </figcaption>
      </figure>
    </section>

    <section id="cheat-vault" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🎮</span> Cheat Vault</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        The Cheat Vault is a place to save and organize old-school cheat codes
        and button combinations for individual games. It is a reference library,
        not a cheat engine. Codes are not automatically supplied for every game.
      </p>
      <h3 id="cheat-disclosure">RetroAchievements fair play disclosure</h3>
      <p class="r-guide__tip">
        <b>Before using a cheat:</b> disable RetroAchievements tracking in your
        emulator entirely, not just Hardcore mode, and use a separate save or
        memory card. Do not load a cheat-modified save when achievement tracking
        is enabled again. Never use cheats to earn achievements or leaderboard
        scores unfairly. Imported codes and links are references only. Check the
        exact platform, region, revision and format. Incorrect cheats can crash
        a game or corrupt saves.
      </p>
      <p>
        RomKing never turns a cheat on by itself: your codes wait, unticked, in
        the player's Cheats menu. It does not turn off achievement tracking or
        isolate saves for you. The acknowledgment only unlocks the list. Read
        the
        <a
          href="https://docs.retroachievements.org/guidelines/users/global-leaderboard-and-achievement-hunting-rules"
          target="_blank"
          rel="noopener noreferrer"
          >RetroAchievements fair play rules</a
        >
        before using cheats.
      </p>
      <h3 id="cheat-private">Save a private code</h3>
      <ol class="r-guide__steps">
        <li>
          Open a game's details page and select <b>Cheat Vault</b>, next to
          Notes. On a narrow screen, scroll the game tabs.
        </li>
        <li>
          Read the warning and check
          <b>I understand and want to view my cheat codes</b>.
        </li>
        <li>
          Choose <b>Add</b>. Enter a name, optional category, optional game
          version or code format, and the actual code or button combination.
          Choose <b>Save</b>.
        </li>
        <li>
          Use the star to favorite a reference, the copy icon to copy it, and
          the pencil to edit it. Search and Favorites only help you find saved
          references. Your private codes and favorites follow your account
          across devices.
        </li>
      </ol>
      <figure>
        <img
          :src="img('cheat-warning')"
          alt="The Cheat Vault tab showing the yellow fair play warning and the acknowledgement checkbox"
          loading="lazy"
        />
        <figcaption>
          Step 1: the fair play warning. Tick the box to open the vault.
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('cheat-add')"
          alt="The add form filled in with Infinite lives, Lives, USA / Game Genie and a code"
          loading="lazy"
        />
        <figcaption>
          Step 2: adding a code. Example: name "Infinite lives", category
          "Lives", version "USA / Game Genie".
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('cheat-list')"
          alt="A saved code card with copy, edit and delete buttons, and the shared cheat catalog below it"
          loading="lazy"
        />
        <figcaption>
          Step 3: the saved code, with copy, edit and delete buttons. The shared
          catalog sits underneath.
        </figcaption>
      </figure>
      <figure class="r-guide__phone">
        <img
          :src="img('cheat-phone')"
          alt="The Cheat Vault on a phone with the warning, search, Favorites only and Add"
          loading="lazy"
        />
        <figcaption>The same vault on a phone.</figcaption>
      </figure>
      <p>
        Example codes in these pictures are made up for the Guide. Codes only
        work for the exact game version and format they were written for, so
        note the version when you save one.
      </p>
      <p>
        Example: to organize a code for Final Fantasy VII, enter
        <b>Infinite Gil (example)</b> as the name, <b>Money</b> as the category,
        and <b>PS1 / USA / GameShark</b> as the version and format. Paste a real
        code verified for your exact file in the code field. This example is a
        label, not a working cheat code.
      </p>
      <p>
        To use a saved reference, copy it and open your emulator's cheat menu
        during a separate, non-achievement session. Check the emulator's
        supported code format. Enter and enable the code manually. Before
        returning to normal achievement play, turn off the cheats and load a
        clean save. Not every emulator supports every cheat format.
      </p>
      <h3 id="cheat-finder">Cheat Finder and private imports</h3>
      <ol class="r-guide__steps">
        <li>
          After acknowledging the disclosure, select a provider in Cheat Finder.
          RomKing searches by game title, platform and region. Links open the
          external site. RomKing only reads a site when you import a link from
          it (see Import cheats automatically below).
        </li>
        <li>
          Paste a supported HTTPS source URL and choose Save. Your source is
          stored as a private reference in your vault. Open it again from its
          saved card.
        </li>
        <li>
          Choose a local RetroArch .cht or PCSX2 .pnach file. Preview the code
          references, select individual entries or Select all, and enter the
          exact game version. Up to 50 entries and 128 KB are supported.
        </li>
        <li>
          Confirm the version and format, then choose Save. Existing identical
          codes are skipped. The importer does not verify compatibility, apply
          codes or alter the emulator. For GameShark, Action Replay,
          CodeBreaker, Game Genie or button combinations, use Add and enter the
          code and format manually.
        </li>
        <li>
          On phones and tablets, the provider buttons wrap and the file picker
          accepts local files. Shared imports use the licensed manifest workflow
          below, not this private import.
        </li>
      </ol>
      <figure>
        <img
          :src="img('cheat-finder')"
          alt="Cheat Finder with provider buttons for IGN, GameFAQs, GameHacking.org, SuperCheats, Libretro and GameShark, a source link field and Save"
          loading="lazy"
        />
        <figcaption>
          Step 1 and 2: provider search buttons and a saved HTTPS source link.
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('cheat-finder-import')"
          alt="A local .cht file preview with the version field, Select all, one selected code, the confirm checkbox and Save (1)"
          loading="lazy"
        />
        <figcaption>
          Step 3 and 4: a .cht preview. The code already in the vault is
          skipped, so only the new one is offered: Save (1).
        </figcaption>
      </figure>
      <figure class="r-guide__phone">
        <img
          :src="img('cheat-finder-phone')"
          alt="Cheat Finder on a phone with wrapped provider buttons and the file picker"
          loading="lazy"
        />
        <figcaption>Cheat Finder on a phone.</figcaption>
      </figure>
      <p class="r-guide__tip">
        Example: search for a Game Boy Advance game on GameFAQs, save a source
        link, and import a compatible local .cht file only after checking its
        version. A search result or matching name alone does not prove a code
        works. Automatic remote synchronization is not enabled for sources
        without verified permission.
      </p>
      <h3 id="cheat-auto">Import cheats automatically</h3>
      <ol class="r-guide__steps">
        <li>
          In Cheat Finder, choose Find cheats for this version under RetroArch
          cheat database. RomKing looks up the libretro cheat file made for your
          exact ROM file (for example Rev A rather than the first release) and
          lists every code in it. No link is needed.
          <figure>
            <img
              :src="img('cheat-auto-libretro')"
              alt="RetroArch cheat database in Cheat Finder: the Find cheats for this version button, the Cheat file version picker and the list of codes read from the file"
              loading="lazy"
            />
            <figcaption>
              Step 1: codes from the cheat file for this version.
            </figcaption>
          </figure>
        </li>
        <li>
          If the database has several versions of the game, pick another one in
          Cheat file version. Nothing is ticked for you: tick the codes you want
          (up to 50 per save), check the version, confirm and choose Save.
        </li>
        <li>
          For a GameHacking.org or CheatCC page, paste its link into Source link
          and choose Import from this page. RomKing reads that one page for you
          and lists its codes, with the device (Game Genie, GameShark, Action
          Replay) kept as the format. GameHacking.org asks for 30 seconds
          between reads, so a second import may ask you to wait.
          <figure>
            <img
              :src="img('cheat-auto-direct')"
              alt="A GameHacking.org link in Source link with Import from this page, the note Cheats read from the page: 99, and the codes ready to tick"
              loading="lazy"
            />
            <figcaption>Step 3: one page read, codes ready to tick.</figcaption>
          </figure>
        </li>
        <li>
          GameFAQs, SuperCheats and Neoseeker do not allow servers to read them,
          so their links open in a new tab instead. Copy the page there (Ctrl+A,
          Ctrl+C) and come back: on a computer RomKing reads the copied page by
          itself once you allow clipboard access. On a phone, paste it as shown
          in the next section.
        </li>
      </ol>
      <p class="r-guide__tip">
        RomKing reads a site only when you press the button, one page at a time,
        and only sites whose rules allow it. If a page has no code list (an
        article), it opens in a tab so you can copy it by hand.
      </p>
      <h3 id="cheat-paste">Paste cheats from GameFAQs and other sites</h3>
      <ol class="r-guide__steps">
        <li>
          In Cheat Finder, paste the game's cheats link (for example a GameFAQs
          Cheats page) into Source link and choose Open and import cheats, or
          choose GameFAQs to search for the page. It opens in a new tab.
          <figure>
            <img
              :src="img('cheat-paste-open')"
              alt="Cheat Finder with a GameFAQs Sonic the Hedgehog 2 cheats link, the Open and import cheats button and the note on what to do next"
              loading="lazy"
            />
            <figcaption>
              Step 1: link pasted, Open and import cheats pressed.
            </figcaption>
          </figure>
        </li>
        <li>
          On that page press Ctrl+A, then Ctrl+C to copy the whole page. On a
          phone or tablet, long-press, choose Select all, then Copy. Copying
          just one cheats table also works.
        </li>
        <li>
          Back in RomKing, paste into Paste cheats here (on a computer RomKing
          may already have read the copied page for you). RomKing finds every
          cheat on the page: for entries like "All 7 Chaos Emeralds" the title,
          platform tag (GEN, 3DS, iOS) and description are kept, with the
          contributor's name as credit. Tables with a Code or Password column
          are read too. Menus, the sidebar and votes are ignored.
          <figure>
            <img
              :src="img('cheat-paste-pick')"
              alt="Pasted Sonic the Hedgehog 2 page read into a list of cheats with checkboxes and contributor credits; the 3DS cheat is unticked, Private is selected and Save (2) is ready"
              loading="lazy"
            />
            <figcaption>
              Step 3: the pasted page as a list. The 3DS cheat is unticked.
            </figcaption>
          </figure>
        </li>
        <li>
          Untick anything you do not want, enter the game version, choose
          Private or Public, confirm and choose Save. The cheats are saved in
          your vault, not as a link. Codes already in your vault are skipped,
          and up to 50 are read per paste. Save link only keeps just the link.
          <figure>
            <img
              :src="img('cheat-paste-saved')"
              alt="Two saved Sonic the Hedgehog 2 cheats in the Cheat Vault, each marked Private with its description and contributor credit"
              loading="lazy"
            />
            <figcaption>Step 4: the cheats saved in your vault.</figcaption>
          </figure>
        </li>
      </ol>
      <p class="r-guide__tip">
        GameFAQs and most cheat sites block servers from reading their pages, so
        RomKing never fetches them. The copy happens in your own browser and the
        paste (or the clipboard read) happens on your device; only the cheats
        you save are stored.
      </p>
      <h3 id="cheat-groups">Find your way around a long cheat list</h3>
      <ol class="r-guide__steps">
        <li>
          Saved cheats are grouped by where they came from and the game version,
          for example libretro and the cheat file name. Favorites sit in their
          own group at the top. A group with more than six codes starts folded:
          tap its heading to open or close it. The number on the right is how
          many codes it holds.
          <figure>
            <img
              :src="img('cheat-groups')"
              alt="Cheat Vault with a Favorites group open and a folded libretro group showing its code count"
              loading="lazy"
            />
            <figcaption>Folded groups keep a big import short.</figcaption>
          </figure>
        </li>
        <li>
          Typing in Search opens every group and shows only the codes that
          match. Long codes show two lines: tap the code (or press Enter on it)
          to see all of it.
        </li>
        <li>
          libretro files join every part of a code with a plus sign. RomKing
          shows each address and value on its own line (800615D0 0200), the way
          a GameShark or Game Buster code is printed. Copy still gives the
          original text, which RetroArch reads as is.
        </li>
        <li>
          In Cheat Finder, a list longer than twelve codes scrolls inside its
          own box and gets a Filter codes field, so you can type lives or level
          and tick only those.
        </li>
      </ol>
      <h3 id="cheat-help">What a cheat does and how to use it</h3>
      <p>
        Under every saved cheat, Cheat Vault explains it in up to four short
        lines.
      </p>
      <ul>
        <li>
          <b>What it does</b> says the effect in plain words, like Your health
          stays full all the time. When nobody wrote a description, it is worked
          out from the cheat's name and marked (worked out from the name), so
          check a vaguely named code before relying on it.
        </li>
        <li>
          <b>How to use</b> says how to turn it on. Buttons to press or hold are
          drawn as controller keys: arrows for the D-pad, A and B, Start and
          Select, and the PlayStation shapes. A › between keys means press them
          one after another.
        </li>
        <li>
          <b>Pick a value</b> appears on codes that choose something, like a
          shop item or a wild Pokemon. The digits to change are highlighted;
          look the number up in a list for the game.
        </li>
        <li>
          A warning appears where a code can get the game stuck, like walking
          through walls. Save first.
        </li>
      </ul>
      <figure>
        <img
          :src="img('cheat-help')"
          alt="Cheat Vault on a phone with What it does, How to use and button keys under each cheat"
          loading="lazy"
        />
        <figcaption>
          Each cheat explains itself; button presses show as keys.
        </figcaption>
      </figure>
      <h4>Write your own explanation</h4>
      <ol class="r-guide__steps">
        <li>Choose the pencil on a cheat, or Add for a new one.</li>
        <li>
          Fill in <b>What it does</b>, for example Full life all the time.
        </li>
        <li>
          Fill in <b>Buttons to press</b>, for example Hold B, Select+Up, or Up,
          Down, Left, Right, Square, Triangle for a sequence. Commas mean one
          after another; a plus sign means together.
        </li>
        <li>Choose Save. What you write replaces the automatic text.</li>
      </ol>
      <h4>Turn a cheat on while playing</h4>
      <ol class="r-guide__steps">
        <li>Start the game in RomKing.</li>
        <li>
          Open <b>Cheats</b> in the bottom bar of the player. Your vault's codes
          are already listed there, unticked, with favorites first.
        </li>
        <li>
          Tick the cheat. It works right away. If its How to use line shows
          buttons, press or hold them in the game.
        </li>
        <li>
          Untick it to stop. Some cheats need a restart of the game to switch
          off fully.
        </li>
      </ol>
      <figure>
        <img
          :src="img('cheat-player')"
          alt="The player's Cheats menu listing the vault's cheats with on and off switches"
          loading="lazy"
        />
        <figcaption>
          The player's Cheats menu, filled from your vault.
        </figcaption>
      </figure>
      <h3 id="cheat-sharing">Share cheats with other players</h3>
      <p>
        Cheats are private unless you choose otherwise. Turn on Public when
        saving or importing, or open a cheat with Edit and switch it to Public.
        Each cheat card shows Public or Private.
      </p>
      <p>
        To decide for every game at once, use Share all my cheats on every game
        at the top of Cheat Vault. On makes every cheat you own public and new
        cheats start public; off makes them all private. You can still change
        any single cheat afterwards.
      </p>
      <p>
        Cheats other players shared appear under Shared by other players with
        their name. Choose Save to my vault to keep a private copy. Only people
        who can see the game can see its shared cheats.
      </p>
      <figure>
        <img
          :src="img('cheat-sharing')"
          alt="Cheat Vault with the Share all my cheats switch, Public and Private labels on cheats, and a cheat shared by another player with Save to my vault"
          loading="lazy"
        />
        <figcaption>
          Sharing choices and a cheat shared by another player.
        </figcaption>
      </figure>
      <h3 id="cheat-shared">Shared cheat catalog</h3>
      <p>
        Approved shared references appear below your private codes when they
        match an exact scanned game-file SHA-1. An empty catalog means no
        matching shared references are available yet. Choose
        <b>Submit for review</b> to share a reference, select the exact file and
        code format, enter its name, source and attribution, then paste the
        code. Administrators approve or reject submissions before sharing.
        Approval does not guarantee a code works.
      </p>
      <p>
        Administrators can import up to 50 licensed references at a time. Paste
        a JSON manifest with the exact lowercase SHA-1, license, source with
        creator attribution, and entries. Each entry needs a title, code and
        format. Duplicate codes are skipped and imports await review.
      </p>
      <pre v-pre class="r-guide__cheat-manifest">
{
  "file_sha1": "0123456789012345678901234567890123456789",
  "license": "CC-BY-SA-4.0",
  "source": "Creator name and source URL, with any changes noted",
  "entries": [
    { "title": "Example only", "code": "EXAMPLE", "format": "other" }
  ]
}</pre>
    </section>

    <section id="achievements" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🏆</span> RetroAchievements</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <h3 id="why-ra">Why use it?</h3>
      <ul class="r-guide__list">
        <li>
          <b>New goals in old games.</b> Fans made achievement sets for
          thousands of retro games: beat a boss without getting hit, find every
          secret, finish under a time. It gives you a reason to replay games you
          already know.
        </li>
        <li>
          <b>See how far you've got.</b> Every game shows your progress, and
          getting every achievement in a game "masters" it.
        </li>
        <li>
          <b>Play with friends.</b> Compare with everyone on this server on
          <b>Top players</b>, and with players around the world on
          RetroAchievements.
        </li>
        <li>
          <b>Hardcore mode</b> for a real challenge: no save states or rewind,
          and only Hardcore points count for the world rankings.
        </li>
        <li>
          <b>Free, and nothing to set up</b> in RomKing besides your account.
          Your achievements follow you to any RetroAchievements app, on any
          device.
        </li>
      </ul>
      <p>
        Want the full picture? This 11-minute video explains what
        RetroAchievements is and why people love it:
        <a
          href="https://www.youtube.com/watch?v=3QjFCgl-J0M"
          target="_blank"
          rel="noopener"
          >The World of Retro Achievements (YouTube)</a
        >.
      </p>
      <div class="r-guide__video">
        <iframe
          src="https://www.youtube-nocookie.com/embed/3QjFCgl-J0M"
          title="The World of Retro Achievements (YouTube)"
          loading="lazy"
          allow="
            accelerometer;
            encrypted-media;
            gyroscope;
            picture-in-picture;
            fullscreen;
          "
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        />
      </div>
      <h3 id="ra-setup">Set it up</h3>
      <p>
        Earn trophies in classic games, like on Xbox and PlayStation. It's free:
      </p>
      <ol class="r-guide__steps">
        <li>
          Make an account at
          <a href="https://retroachievements.org" target="_blank" rel="noopener"
            >retroachievements.org</a
          >.
        </li>
        <li>
          In RomKing open your <b>Profile</b>, enter your RetroAchievements name
          and password in the RetroAchievements section, and save.
        </li>
        <li>Play! Achievements pop up as you unlock them.</li>
      </ol>
      <ul class="r-guide__list">
        <li>
          While playing, press the <b>trophy</b> button to see your progress.
          The game pauses while you look.
        </li>
        <li>
          A game's <b>Achievements</b> tab shows how other players on the server
          are doing.
        </li>
        <li>
          Games with achievements you haven't started show a gold
          <b>trophy</b> with the number to earn on their cover. Once you unlock
          one, it turns into a progress bar along the bottom of the cover.
        </li>
        <li>
          To list only games with achievements, open <b>Filters</b> in any game
          list and set <b>RetroAchievements</b>.
        </li>
        <li>
          When you leave a streamed game, its page tells you which achievements
          you unlocked that session. It can take up to a minute to appear while
          RetroAchievements catches up.
        </li>
        <li>
          The <b>Top players</b> card on Home ranks everyone on the server by
          achievements unlocked. Use the <b>Week</b>, <b>Month</b> and
          <b>All time</b> switch at the top of the card to pick the period (a
          week starts on Monday). The full leaderboard has the same three tabs.
          Tap the list to see every player's totals and latest unlocks, plus
          their RetroAchievements profile: casual and Hardcore points, member
          since, what they played last, and their last games with a progress bar
          (tap one to open it in the library). Their RA name links to their
          profile, and their RA picture shows next to their RomKing one when the
          two are different. Switch to the <b>RetroAchievements</b> board at the
          top to compare with everyone on RA: each RomKing player's Hardcore and
          casual points and world rank (RA ranks by Hardcore points only, so a
          casual-only player shows as not ranked yet), plus RetroAchievements'
          top 10. Don't want to be listed? Turn off
          <b>Share my achievement progress</b> in Settings › User interface.
        </li>
        <li>
          <b>Your Ascension.</b> Open the full leaderboard and your own row
          shows your RomKing level: 10 XP for every achievement, and a new level
          every 100 XP. It also has a <b>weekly</b> and a
          <b>monthly challenge</b>
          (how many achievements you want to unlock; change the numbers right
          there), plus badges for your first achievement and first mastery. Only
          you see your own panel. Weeks reset on Monday and months on the 1st
          (UTC).
        </li>
        <li>
          <b>Community challenges.</b> A card on Home with a shared goal for the
          week (50 achievements) and the month (200), counting everyone who
          shares their progress. Tap the card to see each goal, who helped most
          and your own share (your row is marked <b>You</b>). Each achievement
          counts once per player.
        </li>
        <li>
          <b>Game of the Week.</b> A card on Home with a game picked just for
          you from what you can play. It stays the same all week and changes on
          Monday. Turn it on or off, or move it, in Settings › User interface ›
          Widgets.
        </li>
        <li>
          <b>Smart Game Roulette.</b> The <b>Random pick</b> card on Home has a
          tune button (the sliders next to the die). Pick where the game comes
          from: <b>Anything</b> (plain random), <b>Smart mix</b>,
          <b>Want to play</b>, <b>Unfinished games</b>, <b>Never played</b>,
          <b>With achievements</b>, <b>Couch co-op</b> or
          <b>Recommended for you</b>. You can also say how much time you have
          (games are measured with HowLongToBeat), and pick a genre or a
          platform. Each pick says why it was chosen, the die rolls again, and
          tapping the game opens it. Your choice is remembered on this device.
        </li>
        <li>
          <b>Family Game Night.</b> A card on Home for finding games to play
          together. Press <b>Search</b>, then choose <b>Split screen</b>,
          <b>Co-operative</b> or <b>Multiplayer</b>, and narrow it down by
          platform, number of players and age rating. Press
          <b>Random pick</b> to let RomKing pick one. These details come from
          game metadata, so check that a game really has local multiplayer
          before you start. Turn the card on or off in Settings › User interface
          › Widgets.
        </li>
        <li>
          <b>Local Tournament Planner.</b> Playing against friends on the couch?
          Press <b>Local Tournament Planner</b> on Home (next to Reorder home
          rows), give the tournament a name and type 2 to 16 players, one per
          line. RomKing draws a knockout bracket and gives byes when the numbers
          are uneven. Enter both scores for a match and the winner moves on;
          <b>Undo last result</b> fixes a mistake. Tournaments are saved in this
          browser for your account only.
        </li>
        <li>
          No profile picture? Link RetroAchievements and RomKing uses your RA
          picture.
        </li>
      </ul>
      <figure>
        <img
          :src="img('top-players')"
          alt="The Top players card with Week, Month and All time"
          loading="lazy"
        />
        <figcaption>
          The Top players card on Home. Pick Week, Month or All time.
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('family-night')"
          alt="The Family Game Night window with game mode, platform, players and age rating choices"
          loading="lazy"
        />
        <figcaption>
          Family Game Night: pick a game mode and narrow it down.
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('tournament')"
          alt="A Local Tournament Planner bracket with four players and a first round of matches"
          loading="lazy"
        />
        <figcaption>
          A four-player bracket in the Local Tournament Planner.
        </figcaption>
      </figure>
      <h3 id="metadata-manager">Metadata Manager</h3>
      <p>
        Administrators can open Settings, Library management, then Metadata
        Manager. Choose a category to review games missing a cover, description,
        genre, age rating, game mode, developer, publisher or franchise. Counts
        cover visible games that are not marked missing from disk. Some games
        naturally have no franchise or official age rating.
      </p>
      <p>
        Open a game to edit or match it. For shared tags, select two or more
        games from the displayed list and press Edit selected games to use the
        bulk editor. Review each change before applying it. Use Refresh checks
        to update the counts. The list shows the first 60 games in each
        category. Nothing is automatically changed or deleted.
      </p>
      <h3 id="metadata-tools">Metadata tools: suggestions, history, backup</h3>
      <p>
        Below the Metadata Manager, administrators get three more tools. Every
        change they make goes through History, so it can be undone.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>Suggestions</b>: pick a missing field, such as Genres. RomKing
          offers values from the same game on another platform (Pocket Quest on
          NES fills in from Pocket Quest on SNES) or from other games in its
          series (Pocket Quest II from Pocket Quest). Age ratings only come from
          the same game. Apply one, or select several and Apply selected.
          Nothing is saved until you apply it.
        </li>
        <li>
          <b>History</b>: recent metadata changes from the game editor, the bulk
          editor, suggestions and imports, with what each field was before and
          after. <b>Undo</b> puts back what a change replaced. If the game was
          changed again since, Undo is refused so the newer change isn't lost.
          History lasts as long as the activity log (90 days by default).
        </li>
        <li>
          <b>Backup</b>: <b>Export backup</b> saves every game's own metadata
          (the values you set, not the providers') to a JSON file.
          <b>Import backup</b> reads such a file here or on another RomKing
          server, matches games by platform folder and file name, and shows what
          will change before you press Apply import.
        </li>
      </ul>
      <h3 id="bulk-game-editor">Bulk game editor</h3>
      <p>
        In Search, Platforms or Collections, select 2 to 100 games and press the
        pencil in the floating selection bar. Only users with permission to edit
        games can use this editor.
      </p>
      <p>
        Mixed values are left unchanged unless you choose Add, Remove or
        Replace. For example, select five NFL Street games, choose Replace for
        Franchises, enter NFL Street, and preview the changes before applying.
        An empty override restores automatic metadata rather than hiding it.
        Names, filenames, artwork, provider IDs, saves and ROM files are not
        changed. Use Lock fields for the existing metadata lock controls.
      </p>
      <p>
        If a game changed since the preview or could not be saved, the result
        lists it separately. Reselect those games and preview again.
      </p>
      <h3 id="want-to-play">Want to play</h3>
      <p>
        Keep a list of games you want to get to. On a game's page press
        <b>Want to play</b> (press it again to take it off). Owning a physical
        copy doesn't take a game off the list.
      </p>
      <p>
        On Home, hover over a game cover or focus it with your keyboard or
        controller. On touch screens, the bookmark is visible without hovering.
        Press the bookmark in the upper-left corner to add or remove a game
        without opening its page. Your collection updates automatically.
      </p>
      <p>
        In Search, Platforms or Collections, select several games and press the
        Want to play bookmark in the floating selection bar. It adds every
        selected game if any are not on your list. When all are on your list,
        press the filled bookmark to remove them all.
      </p>
      <figure>
        <img
          :src="img('want-to-play-button')"
          alt="The Want to play button on a game page"
          loading="lazy"
        />
        <figcaption>
          On a game page, press Want to play. It turns purple when the game is
          on your list.
        </figcaption>
      </figure>
      <ul class="r-guide__list">
        <li>
          The first time you mark a game, RomKing makes you a
          <b>Want to play</b> collection in <b>Collections</b>. It's a smart
          collection, so it fills and empties by itself as you mark and unmark
          games. Only you can see it unless you make it public.
        </li>
        <li>
          You can rename it and it stays. If you delete it, it comes back the
          next time you mark a game. You can also open <b>Filters</b> in any
          game list and pick <b>Want to play</b> under Status.
        </li>
        <li>
          Linked to RetroAchievements? Games on your RetroAchievements
          <b>Want to Play</b> list show up on your RomKing list by themselves
          (it checks about every 30 minutes while RomKing syncs your
          achievements). Taking a game off on RetroAchievements takes it off
          here too.
        </li>
        <li>
          It only goes one way: RetroAchievements doesn't let other apps change
          its list, so games you add or remove in RomKing stay in RomKing.
        </li>
        <li>
          Only games in this library can show up. Your Profile's
          RetroAchievements section says how many are on your RetroAchievements
          list and how many of those are here.
        </li>
        <li>
          RetroAchievements only shares the list with this server if you and the
          server's RetroAchievements account follow each other. If your Profile
          says the list is private, follow that account on RetroAchievements and
          ask the server owner to follow you back.
        </li>
      </ul>
      <figure>
        <img
          :src="img('collections')"
          alt="Collections page with the Want to play collection"
          loading="lazy"
        />
        <figcaption>
          Your Want to play collection appears in Collections by itself.
        </figcaption>
      </figure>
      <h3 id="smart-collection-presets">Smart Collection presets</h3>
      <p>
        Open Collections and select Smart Collection presets. Choose a
        collection you own or a public smart collection, then export its recipe.
        Press Copy recipe to put the JSON on your clipboard and share it, or
        paste a recipe from another RomKing library. The recipe contains the
        name and filter rules, not games, account identifiers or artwork. A
        pasted recipe is shown as readable rules (platforms, genres, ratings and
        so on) so you can check it before you press Create to make a new private
        collection.
      </p>
      <p>
        Platform filters use folder names to match the destination library. A
        missing platform, unsupported filter or collection-specific scope cannot
        be imported. Rename a recipe if the name is already taken. Existing
        collections and game files are not changed. Only share recipes with
        names and filter values you are comfortable sharing.
      </p>
      <h3 id="game-journal">Game Journal</h3>
      <p>
        Open a game's Notes tab and choose Play session, Walkthrough, Milestone
        or Review. The journal starts a dated note with a few prompts to help
        you remember where you stopped, track secrets, record progress or write
        a personal review. Edit the title and text, then save. Entries start
        private, just like regular notes. You can explicitly change visibility
        in the editor.
      </p>
      <p>
        Choose Journal only to show your own journal entries newest first, or
        turn it off to return to ordinary notes and community notes. Search
        matches the title and text of visible notes. Entries are saved with your
        RomKing account, not just your browser. No game files, saves or
        achievement data are changed.
      </p>
      <h3 id="game-updates">Game updates for hacks and mods</h3>
      <p>
        Hacks and mods often get new versions. Open the game and choose the
        Updates tab to see every version, newest first, with its release date
        and the list of changes. The newest version is marked Latest.
      </p>
      <p>
        When you open a game that was updated after you last played it, a
        &ldquo;Game has been updated&rdquo; popup lists what&rsquo;s new. It
        shows once per version. Choose See all updates to open the Updates tab.
      </p>
      <p>
        Admins record a version with Record an update: enter the version, the
        release date, an optional headline and one change per line (pasted
        bullet lists work). Each version can be edited or removed later. This
        only records the history; the game file itself is not changed.
      </p>
      <figure>
        <img
          :src="img('game-updates')"
          alt="A game's Updates tab with the latest version and its changes"
          loading="lazy"
        />
        <figcaption>
          The Updates tab: each version with its date and what changed.
        </figcaption>
      </figure>
      <h3 id="version-comparison">Game Version Comparison</h3>
      <p>
        Open a game that you have in more than one version, such as a USA and a
        Europe copy, a later revision, or the same game on another platform.
        Select Compare versions next to the version switcher at the top of the
        page. For a game that only has copies on other platforms, the button is
        under the info grid on the Overview tab.
      </p>
      <p>
        Each copy gets a card with the same rows in the same order: platform,
        regions, languages, revision, size, rating, RetroAchievements, verified
        dump, how it plays here and when you last played it. Values that differ
        between copies are shown in bold, and Only differences hides the rows
        that are the same. The suggested copy is chosen only from those facts:
        it plays here, it is a verified dump, its RetroAchievements hash
        matches, it is in English, it is the newest revision, its rating, and
        your default version. Press Open to go to another copy. Nothing in your
        library is changed.
      </p>
      <h3 id="game-gifts">Game Gift Exchange</h3>
      <p>
        Open a game and choose Recommend game. Select another player who has
        access to it, write an optional personal message, and send it. The
        player receives an in-app notification and can open Game Gifts from
        their user menu to see the recommendation.
      </p>
      <p>
        Accept adds the game to your Want to play collection. You can then mark
        the recommendation as playing or completed, or decline a pending one.
        Your progress in Game Gifts is manual. Only the sender and recipient can
        view recommendations, and games hidden by library permissions are not
        shown. No game files, saves or ownership are transferred.
      </p>
      <figure>
        <img
          :src="img('game-gifts')"
          alt="Game Gifts page with received recommendations marked Declined and Completed"
          loading="lazy"
        />
        <figcaption>Received recommendations in Game Gifts.</figcaption>
      </figure>
      <h3 id="backlog-planner">Backlog Planner</h3>
      <p>
        Open the Play Next widget on Home. Search your Want to play list, or
        select RetroAchievements only to find games with a verified achievement
        set. Add up to 30 games to your planner. Use the arrows to set the
        priority and the calendar button to include a game in this week's plan
        (weeks start Monday in UTC).
      </p>
      <p>
        Estimates use HowLongToBeat main-story times when available, not your
        remaining playtime. Finished and in-progress labels reflect your
        recorded game status and play history. Select a game's name to open its
        page, or press Play in the queue or widget to use the normal game
        launch. The widget picks the first unfinished game in your priority
        order, skipping retired and unavailable games.
      </p>
      <p>
        The queue and weekly selections are saved for your account in this
        browser only. Removing a game from the planner does not change Want to
        play, your progress or your game files. Games no longer available can be
        removed from the queue without exposing their details.
      </p>
      <h3 id="hunt-planner">Achievement Hunt Planner</h3>
      <p>
        The planner helps you choose your next RetroAchievements hunt. Click
        your <b>avatar</b> (top right) and choose
        <b>Achievement Hunt Planner</b>. It works on phones, tablets and with a
        controller.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>Almost there</b>: games you started, closest to mastery first.
        </li>
        <li>
          <b>Beaten</b>: games you beat but have not mastered, fewest
          achievements left first.
        </li>
        <li>
          <b>Gone cold</b>: started games you have not touched for the longest.
        </li>
        <li>
          <b>Not started</b>: library games with achievements you have not
          tried. Your <b>Want to play</b> games come first, then the shortest
          sets. Only files RetroAchievements recognises are listed, because
          other copies of a game never unlock achievements.
        </li>
        <li>
          <b>Casual</b> or <b>Hardcore</b> (top of the page): Casual counts
          every unlock; Hardcore counts only unlocks earned in hardcore mode, so
          softcore beats and completions do not count there. Your choice follows
          you to every device.
        </li>
        <li>
          Tap the <b>pin</b> on a game to add it to <b>My hunts</b> (up to 6).
          Choose <b>Beat</b> or <b>Master</b> as the goal. Your hunts follow you
          to every device.
        </li>
        <li><b>Pick for me</b> suggests one game. Tap it again for another.</li>
        <li>
          Progress comes from your RetroAchievements profile. Add your
          RetroAchievements username in your <b>Profile</b> first; progress
          updates in the background, so a new unlock can take a little while to
          show.
        </li>
      </ul>
      <figure>
        <img
          :src="img('hunt-planner')"
          alt="The Achievement Hunt Planner with the Casual and Hardcore switch at the top"
          loading="lazy"
        />
        <figcaption>
          The Hunt Planner. Casual or Hardcore sits at the top.
        </figcaption>
      </figure>
      <h3 id="achievement-sounds">Achievement sounds</h3>
      <p>
        When you unlock an achievement while streaming a game, RomKing plays a
        sound, like a console does. It's on for everyone, with the
        <b>Retro</b> sound, until you change it. To change it:
      </p>
      <ol class="r-guide__steps">
        <li>Click your <b>avatar</b> (top right) and choose <b>Profile</b>.</li>
        <li>
          Find <b>Achievement sound</b> (under RetroAchievements). Tap a sound
          to pick it, or its <b>▶</b> button to hear it first. It saves straight
          away, on every device you use.
        </li>
      </ol>
      <ul class="r-guide__list">
        <li>
          <b>Four sounds</b>: Crystal, Retro (the default), Trophy and Pop.
        </li>
        <li>
          <b>Your own sound</b>: press <b>Add your own sound</b> and choose an
          MP3, OGG, M4A or WAV file up to 1 MB (a short 1–3 second sound works
          best). Only you hear it. <b>Replace</b> or <b>Remove</b> it any time;
          removing it puts you back on Retro.
        </li>
        <li>
          <b>Random sound each time</b> (off unless you turn it on): every
          unlock plays one of the sounds at random, yours included if you added
          one.
        </li>
        <li>
          <b>Turn the game down</b> (on by default): the game gets quieter while
          the sound plays and comes back up after, like a sat-nav voice over
          your music. A muted game stays muted.
        </li>
        <li>
          <b>Sound volume</b> sets how loud the sound is, apart from the game.
        </li>
        <li>
          Don't like sounds? Pick <b>Off</b>. The unlock pop-up in the game
          still shows.
        </li>
        <li>
          Works for games that run in RetroArch (most systems). GameCube, Wii
          and PS2 games still show their own unlock pop-ups, without the sound.
        </li>
      </ul>
      <h3>Softcore and Hardcore</h3>
      <p>
        RetroAchievements has two modes. Everyone starts on <b>Softcore</b>, so
        you don't have to do anything unless you want Hardcore. To change it:
      </p>
      <ol class="r-guide__steps">
        <li>Click your <b>avatar</b> (top right) and choose <b>Profile</b>.</li>
        <li>
          In the <b>RetroAchievements</b> section (your account must be linked),
          open <b>Achievement mode</b> and pick <b>Softcore</b> or
          <b>Hardcore</b>. It saves straight away.
        </li>
        <li>
          Start your next game. The mode applies to games you stream from the
          next time you press <b>Play</b>; a game that's already running keeps
          the mode it started with.
        </li>
      </ol>
      <ul class="r-guide__list">
        <li>
          <b>Softcore (the default)</b>: play the way you always have. Save
          states, <b>Restore</b> and resuming from a save state all work.
          Unlocks show as Softcore on your RetroAchievements profile, and
          leaderboards are off.
        </li>
        <li>
          <b>Hardcore</b>: the "no shortcuts" mode. Unlocks count toward your
          main Hardcore points, finishing every achievement in a game counts as
          <b>Mastered</b> (gold) instead of Completed, and leaderboards are on.
          In exchange, the game won't let you <b>load</b> a save state: the
          stream bar's <b>Restore</b> button is greyed out. You can still
          <b>save</b> to a slot, and the game's own saves work as normal.
        </li>
        <li>
          Starting a game <b>from a save state</b> (picking a state when you
          press Play) always plays that session in Softcore, even if you picked
          Hardcore. Start from the game's own save, or a fresh boot, to play in
          Hardcore.
        </li>
        <li>
          Switching from Hardcore to Softcore is fine at any time. Unlocks you
          earned in Hardcore stay Hardcore.
        </li>
      </ul>
      <figure>
        <img
          :src="img('achievements-panel')"
          alt="Achievements panel in a game"
          loading="lazy"
        />
        <figcaption>The achievements panel, over a paused game.</figcaption>
      </figure>
      <figure>
        <img
          :src="img('players')"
          alt="Players on this server"
          loading="lazy"
        />
        <figcaption>
          Players on this server, on the Achievements tab.
        </figcaption>
      </figure>
    </section>

    <section id="find" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🔎</span> Finding games</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li><b>Home</b>: what you played last, new games and suggestions.</li>
        <li>
          <b>Platforms</b>: browse by console (SNES, PlayStation, Game Boy…).
        </li>
        <li><b>Collections</b>: hand-picked lists, and your own.</li>
        <li><b>Search</b>: type any part of a name.</li>
        <li>
          <b>Compatibility</b>: on a game's page, the row of chips tells you
          what to expect before you press Play. <b>Verified playable</b> means
          its last stream started fine; <b>Launch failed</b> means it did not
          (hover or hold the chip for the reason, and tell the admin).
          <b>Needs BIOS</b> means the console's BIOS file is missing.
          <b>Achievements supported</b> means this exact file works with
          RetroAchievements; <b>unconfirmed</b> means the game is linked but the
          file is not confirmed yet. <b>Streams</b> and
          <b>Plays in browser</b> say how you can play it.
        </li>
        <li>
          <b>Filters</b> (the filter button above the games): narrow any list by
          console, genre, players and more. <b>ROM hack</b> shows only fan-made
          hacks (marked 🔧 <b>Hack</b> on the cover) when set to Yes, or hides
          them when set to No.
        </li>
        <li>
          <b>Missing files</b>: games we know about but don't have yet. Press
          <b>Request</b> if you want one.
        </li>
        <li>
          <b>Total time gaming</b>: on a game's page, under Last played, is how
          long you've played that game in all, counting every device. It shows
          once you've played the game.
        </li>
        <li>
          <b>Library stats</b> on Home also shows your
          <b>Total time gaming</b> for every game added together, in hours and
          minutes. Tap it to open your <b>Stats center</b>.
        </li>
        <li>
          <b>Gamer profile</b>: open your account menu to see your private
          dashboard with Ascension goals, synced RetroAchievements totals,
          recent visible unlocks, and the current year’s playtime and top games.
          Your profile is only for you, even when achievement sharing is off.
          See <a href="#series-tracker">Game Series Tracker</a> below.
        </li>
        <li>
          <b>Stats center</b> (Playtime wrapped): pick a year or a month to see
          hours played, games, sessions, days played, best and current streak,
          average and longest session, your most played games and consoles, and
          charts for the day of the week, the month and the time of day. The
          <b>activity calendar</b> has one square per day, darker the longer you
          played; hold or hover a square for that day's time. On a phone the
          year calendar scrolls sideways and starts at today's date in the
          current year. Only your own play counts, and days follow UTC. Select
          <b>Download CSV</b> to export the selected period's summary, top games
          and platforms, and chart data. Times are in milliseconds and dates are
          in UTC; current streak covers all your play history. The file contains
          only your own visible stats, not individual sessions.
        </li>
        <li>
          <b>24-hour clock</b>: prefer 19:56 to 7:56 PM (military time)? Turn on
          <b>24-hour clock</b> in <b>Settings</b> › <b>User interface</b>, under
          Language. Every date and time in RomKing follows it.
        </li>
      </ul>
      <figure>
        <img :src="img('game-page')" alt="A game page" loading="lazy" />
        <figcaption>
          Click any game to open its page: <b>Play</b>, the number of players,
          and tabs for files, media, achievements and saves.
        </figcaption>
      </figure>
      <h3 id="series-tracker">Game Series Tracker</h3>
      <p>
        See how far you are through a series. Open your avatar menu (top right)
        › <b>Gamer profile</b> and scroll to <b>Game Series Tracker</b>.
      </p>
      <ul class="r-guide__list">
        <li>
          Choose a franchise or series from the list. Your library's games in it
          show in release order, oldest first.
        </li>
        <li>
          Each game shows its status (finished, playing, not started) and, for
          games RetroAchievements recognises, your achievement progress.
        </li>
        <li>
          The bar at the top shows how many you have finished, and
          <b>Next up</b> suggests the first game you have not finished yet.
        </li>
      </ul>
      <figure>
        <img
          :src="img('series-tracker')"
          alt="The Game Series Tracker showing a series in release order with progress and the next game to play"
          loading="lazy"
        />
        <figcaption>
          A series in release order, with your progress and the next game to
          play.
        </figcaption>
      </figure>
    </section>

    <section id="play" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">▶️</span> Playing a game</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ol class="r-guide__steps">
        <li>Open the game and press <b>Play</b>.</li>
        <li>
          Big games (PlayStation 2, GameCube, Wii, Dreamcast…) and many others
          <b>stream</b> from the server. Pick your save and a
          <b>Stream quality</b>: <i>Auto</i>, <i>Smooth</i> for phones and busy
          Wi-Fi, or <i>Sharp</i> for a wired PC. Your choice is remembered.
        </li>
        <li>
          To leave, press <kbd>Esc</kbd> twice (or hold <b>Select + Start</b> on
          a controller) for the exit menu, or use the buttons in the bar at the
          top of the screen.
        </li>
        <li>
          On a phone or tablet, tap the small tab at the top of the game, just
          right of the middle, to bring up that bar, then tap
          <b>Save to a slot &amp; exit</b>.
        </li>
        <li>
          Games that play in the browser (on a phone, older consoles like the
          NES) ask the same thing when you tap <b>Quit</b>:
          <b>Save and exit</b>, <b>Exit without saving</b> or
          <b>Keep playing</b>. Games without their own save, like Super Mario
          Bros., only keep your place if you pick Save and exit.
        </li>
      </ol>
      <figure>
        <img :src="img('stream-setup')" alt="Stream setup" loading="lazy" />
        <figcaption>
          Stream setup: your saves, quality, and <b>Multiplayer mode</b>.
        </figcaption>
      </figure>

      <h3 id="launch-links">Launch links &amp; NFC tags</h3>
      <p>
        A launch link opens RomKing and starts a game straight away, the same
        way the <b>Play</b> button does. You still need to be signed in.
      </p>
      <ol class="r-guide__steps">
        <li>
          On the game page, press the <b>QR code</b> button (or
          <b>Share (QR code)</b> in the <b>⋯</b> menu, also on game cards), then
          choose <b>Launch</b>.
        </li>
        <li>
          <b>QR card</b>: print or save the code. Scanning it with a phone
          camera starts the game.
        </li>
        <li>
          <b>Bookmark or home screen</b>: press <b>Copy link</b>, then paste it
          into a bookmark. On a phone, open the link and use your browser's
          <i>Add to Home Screen</i> for a one-tap icon.
        </li>
        <li>
          <b>NFC tag</b>: on an Android phone in Chrome, press
          <b>Write to NFC tag</b> and hold a blank tag (NTAG213 or bigger) to
          the back of the phone. After that, any phone, iPhone included, can tap
          the tag to play. Stick tags on game cases or amiibo-style figures.
        </li>
      </ol>
      <p>Games that can't be played here open on their game page instead.</p>
    </section>

    <section id="steam-shortcuts" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🎮</span> Steam shortcuts</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Add playable RomKing games to your Steam library as non-Steam shortcuts
        using Steam ROM Manager (SRM). Windows is supported, with experimental
        support for Steam Deck and desktop Linux. No Node.js or Steam login is
        required in RomKing. Your games and saves stay in RomKing.
      </p>
      <figure>
        <img
          src="/rommking-guide/steam-shortcuts.png"
          alt="Diagram: export a JSON file, select the Manual parser, preview and choose artwork, then save to Steam"
          loading="lazy"
        />
        <figcaption>
          Set up a Manual parser once, then add many RomKing games from your
          exported files.
        </figcaption>
      </figure>
      <h3>Export games from your PC</h3>
      <ol>
        <li>
          On a desktop-sized window, open a game's More menu and choose
          <b>Export Steam shortcut</b>.
        </li>
        <li>
          To export a collection, platform or search result, select games (or
          choose Select all). Open the selection download menu and choose
          <b>Export Steam shortcuts</b>. Select up to 10,000 games at a time.
          Unplayable games are skipped.
        </li>
        <li>
          Save the JSON files in a dedicated folder, such as
          <code>C:\RomKingSteam</code>. Replace an older export of the same
          selection instead of keeping multiple duplicate files in that folder.
        </li>
      </ol>
      <h3>Set up Steam ROM Manager</h3>
      <ol>
        <li>
          Download
          <a
            href="https://github.com/SteamGridDB/steam-rom-manager/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            >Steam ROM Manager</a
          >
          for your operating system. Exit Steam completely before saving
          changes.
        </li>
        <li>
          Create a parser, select the <b>Manual</b> parser type, name it
          RomKing, and point its Manifests Directory to your dedicated JSON
          folder. Choose your local Steam installation and account if prompted.
          You can assign the Steam category RomKing in the parser settings.
        </li>
        <li>
          Save and test the parser, then open Add Games, select the RomKing
          parser and generate the preview. Check game names and choose the
          artwork Steam ROM Manager finds through SteamGridDB. Save the reviewed
          entries to Steam.
        </li>
        <li>
          Reopen Steam, choose a non-Steam game and launch it. Sign in to
          RomKing in your browser if prompted. EmulatorJS shortcuts start the
          game automatically when there is one bootable file, using the normal
          resume selection. Other players or games needing setup still show the
          Play screen. If fullscreen is blocked by the browser, use the in-game
          fullscreen control.
        </li>
      </ol>
      <p>
        On Windows, the export defaults to the standard installation of Edge, or
        Chrome if you exported from Chrome. If your browser lives elsewhere,
        edit the JSON file's <code>target</code> and <code>startIn</code>
        fields to its executable and containing folder. Keep
        <code>launchOptions</code> separate. The files contain only game titles,
        browser paths and player addresses, never credentials.
      </p>
      <h3>Steam Deck and desktop Linux (experimental)</h3>
      <ol>
        <li>
          On Steam Deck, switch to Desktop Mode. Install Google Chrome from
          Discover, or install the <code>com.google.Chrome</code> Flatpak on
          desktop Linux.
        </li>
        <li>
          Open RomKing on that device and export your games as above. Save the
          JSON files in a separate folder, for example
          <code>~/Documents/RomKingSteam</code>.
        </li>
        <li>
          Use the Linux version of Steam ROM Manager and point the Manual parser
          to that folder. Preview the shortcuts, save them to Steam and reopen
          Steam. On Steam Deck, return to Gaming Mode to try them.
        </li>
      </ol>
      <p>
        Desktop Linux exports target <code>/usr/bin/flatpak</code> and start
        their launch options with <code>run com.google.Chrome</code>. If you use
        a native Chrome installation instead, change <code>target</code> and
        <code>startIn</code> to its executable and folder, and remove that
        prefix from <code>launchOptions</code>. The rest of the launch options
        stay the same. Export from your intended device so that Windows and
        Linux paths are not mixed.
      </p>
      <h3>Controller input and fallback</h3>
      <p>
        Steam shortcuts include
        <code>--autoplay-policy=no-user-gesture-required</code> before
        <code>--app=</code> so Edge or Chrome can start game audio without a
        click. If an older shortcut opens a blank screen, add that flag at the
        start of the browser arguments in Steam Properties &gt; Launch Options
        (after <code>run com.google.Chrome</code> on Linux), or re-export the
        shortcut. If the browser was already running and ignores the flag, click
        inside the game window or close the browser and relaunch from Steam. A
        delayed start hint appears if startup seems to be waiting for a browser
        gesture. Click inside the game or press a keyboard key. To leave, hold
        Select + Start on a controller or open the game menu and choose
        <b>Exit to Steam</b>, then Save and quit. The player tries to close the
        game window after saving; if your browser prevents this, it returns to
        game details. Press <b>Alt+F4</b> to close that window.
      </p>
      <p>
        If a controller sends double inputs, open the Steam shortcut's
        controller settings and try disabling Steam Input for that shortcut.
        Restart the game after changing the setting.
      </p>
      <p>
        If you prefer not to use Steam ROM Manager, the
        <a href="/romking-steam-import.mjs" download
          >Windows command-line importer</a
        >
        also accepts Windows JSON exports of up to 1,000 games. It requires
        Node.js 22.2 or newer. Run <code>node</code> followed by
        <code>romking-steam-import.mjs</code> and the JSON filename. Preview
        first, then add <code>--apply</code> only after closing Steam. It backs
        up existing shortcuts and skips duplicate player addresses.
      </p>
    </section>

    <section id="requirements" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">💻</span> System requirements</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Streamed games run on the RomKing server, so your device only shows the
        picture and sends your buttons. You do not need a gaming PC. What
        matters most is a steady connection.
      </p>
      <h3 id="requirements-stream">Streamed games (all consoles)</h3>
      <ul class="r-guide__list">
        <li>
          <b>Minimum:</b> any phone, tablet or computer with an up-to-date
          Chrome, Edge, Firefox or Safari; 10 Mbps internet and Wi-Fi with a
          good signal. Pick <i>Smooth</i> quality.
        </li>
        <li>
          <b>Recommended:</b> 25 Mbps or faster, a wired connection or 5 GHz
          Wi-Fi close to the router, and a controller (USB or Bluetooth). Pick
          <i>Auto</i> or <i>Sharp</i>.
        </li>
        <li>
          <b>Avoid:</b> busy public Wi-Fi, VPNs and mobile data with a weak
          signal. They cause stutter and lag no matter how fast your device is.
        </li>
      </ul>
      <h3 id="requirements-browser">Games that play in the browser</h3>
      <p>
        Older consoles (NES, SNES, Game Boy, Genesis and similar) can run on
        your own device instead, which works with no stream at all.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>Minimum:</b> a phone or tablet from 2019 or newer, or a computer
          with a dual-core processor and 4 GB of memory.
        </li>
        <li>
          <b>Recommended:</b> a phone or tablet from 2021 or newer, or a
          computer with a quad-core processor and 8 GB of memory. Nintendo 64,
          PlayStation and Nintendo DS games need the most power, so stream them
          on older devices.
        </li>
      </ul>
      <h3 id="requirements-later">Coming later</h3>
      <p>
        PlayStation 4 and Xbox 360 games are in the library but are switched off
        for now. They need a server upgrade before they can play smoothly.
      </p>
    </section>

    <section id="controls" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🎮</span> Controls</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li>
          <b>Controller</b>: plug in or pair any gamepad (Xbox, PlayStation,
          Switch Pro…) and press a button once so the browser sees it.
        </li>
        <li>
          <b>Browse with a controller</b>: use the D-pad or left stick to move,
          A to select, and B to go back. LB and RB switch sections. LT and RT or
          the right stick move a page at a time. These shortcuts are off during
          gameplay and do not move the library behind an open dialog.
        </li>
        <li>
          On Home, controller focus starts on a loaded game card when available.
          Move up to change the layout or down to browse more games. Your last
          focused card is restored when it is still present.
        </li>
        <li><b>Keyboard</b>: works too, on a computer.</li>
        <li>
          <b>Phone or tablet</b>: on-screen buttons appear by themselves and
          match the console: N64, PlayStation and GameCube get two sticks and
          triggers (on N64 the right stick is the C-buttons), Game Boy and NES
          just A and B. Tap <b>Size</b> (M or L) to resize them and
          <b>Buttons</b> to keep them showing or let them fade away. A layout
          you pick with the gear is remembered for that console.
        </li>
        <li>
          <b>Change what a button does</b> (streamed games): set it for a whole
          console in Settings › User interface › <b>Controller layout</b>, or
          for one game with <b>Controller layout</b> on its page (under the
          borders). A game's own layout wins over the console's. It applies only
          to you and starts with your next game. It works for Wii U games (Cemu)
          as well as the RetroArch consoles. Step by step:
          <a href="#controller-layout">Change your controller layout</a>.
        </li>
        <li>
          Every game page has a <b>How to play</b> card with tips for that game:
          touch screens, mouse games, arcade coins and more.
        </li>
      </ul>
      <h3 id="controller-layout">Change your controller layout</h3>
      <p>
        Pick what each button does when you stream a retro game. Your layout is
        saved to your account, so other players keep theirs.
      </p>
      <ol class="r-guide__steps">
        <li>
          <b>For a whole console</b>: open Settings › User interface ›
          <b>Controller layout (streamed games)</b>, choose the console under
          <b>Platform</b>, then for each button pick what it sends.
        </li>
        <li>
          <b>For one game</b>: open the game's page, find
          <b>Controller layout</b> (under the borders) and press
          <b>Change for this game</b>. Press <b>Done</b> when you're finished. A
          game's own layout wins over the console's.
        </li>
        <li>
          <b>Swap A and B</b> flips the two main buttons in one tap (handy for
          "confirm" and "back"). <b>Reset to default</b> (or
          <b>Use my … layout</b> on a game page) puts it back.
        </li>
        <li>
          Start a new game to use it. A game that's already running keeps the
          old layout.
        </li>
      </ol>
      <p>
        The names are the buttons' places on a Super Nintendo pad, not the
        letters printed on yours:
      </p>
      <ul class="r-guide__list">
        <li><b>A</b> = right button: ○ on PlayStation, B on Xbox.</li>
        <li><b>B</b> = bottom button: ✕ on PlayStation, A on Xbox.</li>
        <li><b>X</b> = top button: △ on PlayStation, Y on Xbox.</li>
        <li><b>Y</b> = left button: □ on PlayStation, X on Xbox.</li>
        <li>
          <b>L</b> / <b>R</b> are the shoulder buttons, and <b>L2</b> /
          <b>R2</b> the triggers.
        </li>
      </ul>
      <p>
        Works for streamed RetroArch games (most retro consoles). GameCube, Wii
        and PS2 use their own controls.
      </p>
      <figure>
        <img
          :src="img('controller-layout')"
          alt="Controller layout on a game page with Swap A and B"
          loading="lazy"
        />
        <figcaption>
          On a game page: pick what each button sends, or tap Swap A and B.
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('howto-card')"
          alt="The How to play card"
          loading="lazy"
        />
        <figcaption>The How to play card on a game page.</figcaption>
      </figure>
      <h3 id="controller-port">Move your controller to port 2</h3>
      <p>
        A few games care which port your controller is plugged into. The best
        known is the Psycho Mantis fight in Metal Gear Solid: he "reads your
        mind" and dodges everything until you move your controller to port 2.
      </p>
      <ol class="r-guide__steps">
        <li>
          While the game streams, press <b>🎮 Port 1</b> in the row of buttons
          at the top left. It turns purple and says <b>Port 2</b>.
        </li>
        <li>Keep playing: the switch is instant and the game keeps running.</li>
        <li>
          Press <b>Port 2</b> again to move back to port 1. Do this after the
          fight, because most games only listen to port 1.
        </li>
      </ol>
      <p>
        Only the player holding the controller sees the button. Use it when you
        play alone: if a friend is already player 2, you would both control
        player 2.
      </p>
    </section>

    <section id="saving" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">💾</span> Saving & continuing</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li>
          <b>In-game saves</b> (save points, the game's Save menu) are kept for
          you automatically and come back every time.
        </li>
        <li>
          <b>Save to a slot</b> (in the top bar) saves exactly where you are,
          any time. <b>Save to a slot &amp; exit</b> saves and leaves in one go.
        </li>
        <li>
          Press <b>Play</b> again and stream setup picks your newest save, or
          use <b>Continue playing</b> on Home.
        </li>
        <li>
          On a game's <b>Save data</b> tab you can copy someone's shared save
          into yours, or send one of yours to another player.
        </li>
      </ul>
      <h3 id="saves-download">Take your saves with you</h3>
      <p>
        Open your <b>avatar</b> (top right), then <b>Profile</b>, and scroll to
        <b>Save data</b>. Both downloads are one zip file and work on phones and
        tablets too.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>Download</b> (the first one) is a full backup: every save, save
          state, screenshot and memory card you have.
        </li>
        <li>
          <b>Ready for emulators</b> holds only the newest save of each game,
          named the way emulators look for them, for example
          <code>gba/Pokemon Emerald (USA).srm</code>. Unzip it into the save
          folder of RetroArch or another emulator to keep playing there.
        </li>
        <li>
          These are copies. Changing them never touches the saves RomKing keeps
          for you; to bring a save back in, upload it on the game's
          <b>Save data</b> tab.
        </li>
      </ul>
    </section>

    <section id="together" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">👥</span> Playing together</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Games for 2 or more players (look for "1-2 players" or "1-4 players" on
        the game page) can be played with family and friends:
      </p>
      <ol class="r-guide__steps">
        <li>
          <b>One screen</b>: connect one controller per player to the computer
          or TV. Each one becomes the next player (P1, P2…), like a real
          console.
        </li>
        <li>
          <b>Each on their own device</b>: turn on <b>Multiplayer mode</b> in
          stream setup before you start. Others open the same game in RomKing
          and press <b>Join</b>, and each gets their own player.
        </li>
        <li>
          <b>Phones and tablets</b>: one device's on-screen buttons are one
          player. Each player joins from their own phone, or pair Bluetooth
          controllers to one tablet, one per player.
        </li>
        <li>
          Pick the 2-player mode in the game's menu. The host saves and exits.
        </li>
      </ol>
      <figure class="r-guide__phone">
        <img
          :src="img('phone-guide')"
          alt="Playing together guide on a phone"
          loading="lazy"
        />
        <figcaption>Each 2+ player game shows this on its page.</figcaption>
      </figure>
    </section>

    <section id="discs" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">💿</span> Multi-disc games</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Most multi-disc games, like Chrono Cross, are <b>one entry</b> that
        holds every disc. You start on Disc 1 and swap when the game asks:
      </p>
      <ol class="r-guide__steps">
        <li>
          When the game asks for the next disc, save at a save point first.
        </li>
        <li>
          <b>Stream:</b> press <b>Swap disc</b> on the stream bar and pick "Disc
          2". The game keeps running and loads the new disc.
        </li>
        <li>
          <b>In the browser:</b> open the player's menu and use its disc
          switcher to pick the next disc.
        </li>
      </ol>
      <p>
        Your in-game saves live on <b>your own memory card</b>, which every disc
        shares, so nothing is lost. If the game doesn't carry on by itself, load
        your save from the title screen.
      </p>
      <p class="r-guide__tip">
        💡 A few games, like Final Fantasy VII, VIII and IX, still have one
        entry per disc. For those, save, exit, start the next disc's entry and
        choose
        <b>Continue / Load</b>.
      </p>
      <figure>
        <img
          :src="img('discs-card')"
          alt="Changing discs guide"
          loading="lazy"
        />
        <figcaption>
          Multi-disc games show these steps on their page.
        </figcaption>
      </figure>
    </section>

    <section id="hacks" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🔧</span> ROM hacks</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        A <b>ROM hack</b> is a fan-made version of a game. Fans take the
        original game and change it: new levels, a new story, new characters,
        harder bosses, bug fixes, or newer features added to an older game. They
        aren't official, but the best ones feel like whole new games.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>What they do</b>, a few from this library:
          <b>Pokémon Emerald Imperium</b> and <b>Glazed</b> (new regions and
          Pokémon from later games), <b>Mario Adventure 3</b> (a whole new Super
          Mario Bros. 3), <b>Ocarina of Time: The Sealed Palace</b> and
          <b>Sands of Time</b> (new Zelda adventures),
          <b>Paper Mario: Star Nova</b>,
          <b>Paper Mario: The Tower of Trials</b> (with achievements),
          <b>Donkey Kong Country 2: The Lost Levels</b>,
          <b>Mega Man X6: Survivor</b> (much harder, for experts), and
          <b>Newer Super Mario Bros. Wii</b> (a full new game for Wii).
        </li>
        <li>
          <b>More with achievements</b>: <b>Pokémon Radical Red</b> (a tough
          FireRed remake), <b>Unbound</b> and <b>Odyssey</b> (whole new
          regions), <b>Rocket Edition</b> (play as Team Rocket),
          <b>Origin HeartGold</b>, <b>Blaze Black</b> and <b>Volt White</b>,
          <b>Crystal Clear</b> (open-world Crystal), <b>Polished Crystal</b>,
          <b>Shin Pokémon Red and Blue</b>, <b>Yellow Legacy</b>,
          <b>Super Metroid: Redesign</b>, <b>Ascent</b> and
          <b>Hyper Metroid</b>, <b>Metroid: Rogue Dawn</b>,
          <b>Zelda: Parallel Worlds</b>, <b>Goddess of Wisdom</b> and
          <b>Outlands</b>, <b>Majora's Mask: Masked Quest</b>,
          <b>Chrono Trigger: Flames of Eternity</b>,
          <b>Super Mario 64: Beyond the Cursed Mirror</b> and
          <b>Last Impact</b>, <b>Super Mario Bros. 3Mix</b>,
          <b>Sonic Megamix</b> and <b>Fire Emblem: Vision Quest</b>.
        </li>
        <li>
          <b>Finding them</b>: hacks show a <b>🔧 Hack</b> badge on their cover
          and <b>ROM hack</b> under Release types on their page. In any game
          list, open <b>Filters</b> and set <b>ROM hack</b> to Yes to see only
          hacks, or No to hide them. Some also show in the version list on the
          original game's page.
        </li>
        <li>
          <b>Playing them</b>: just like any other game. Open its page and press
          <b>Play</b>. Nothing to install or patch: RomKing already has the
          finished game ready.
        </li>
        <li>
          <b>Saves</b> are kept apart from the original game, so a hack never
          touches your save in the real one.
        </li>
        <li>
          <b>Achievements</b>: many hacks have their own RetroAchievements set,
          earned separately from the original game. Their page shows it like any
          other game. A few have none (for example Mega Man X6: Survivor, until
          a fixed version comes out).
        </li>
        <li>
          <b>Age rating</b>: a hack gets the same rating as the game it's made
          from. Some are much harder than the original.
        </li>
        <li>
          Want a hack that isn't here? Ask with <b>Request a game</b> on Home.
        </li>
        <li>
          <b>Own folder, own icon</b>: hacks or homebrew can live in their own
          platform folder (set up as a <i>version</i> of the console, so they
          play and get game info the same way). An admin can give that folder
          its own name and icon in the platform's <b>Settings</b> tab, so you
          can tell it apart at a glance.
        </li>
      </ul>
      <figure>
        <img
          :src="img('hack-page')"
          alt="A ROM hack game page showing the ROM hack badge"
          loading="lazy"
        />
        <figcaption>
          A hack's page: the ROM hack badge, its own achievements, and Play.
        </figcaption>
      </figure>
      <figure>
        <img
          :src="img('hack-filter')"
          alt="The ROM hack switch in Filters"
          loading="lazy"
        />
        <figcaption>
          In Filters, set ROM hack to see only hacks, or to hide them.
        </figcaption>
      </figure>
    </section>

    <section id="manuals" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">📖</span> Manuals & walkthroughs</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li>
          Many games have their original <b>instruction manual</b> on the
          <b>Manual</b> tab (under Media), plus strategy guides when we have
          them. New manuals are added automatically every night.
        </li>
        <li>
          The <b>Walkthrough</b> tab has step-by-step guides for many games.
        </li>
        <li>Some games have their soundtrack in the <b>Jukebox</b>.</li>
      </ul>
      <figure>
        <img :src="img('manual')" alt="Manual tab" loading="lazy" />
        <figcaption>
          Pick a manual or strategy guide on the Manual tab.
        </figcaption>
      </figure>
    </section>

    <section id="home-layouts" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2>
          <span aria-hidden="true">🎬</span> Home screen &amp; Cinema Mode
        </h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Pick how the top of your home screen looks with the buttons above it:
        <b>Classic Arcade</b>, <b>Cinema Mode</b>, <b>Cover Flow</b>,
        <b>Handheld Mode</b> or <b>TV Mode</b>. Your choice is saved for your
        account on this device.
      </p>
      <h3 id="home-tv-mode">TV Mode</h3>
      <p>
        Choose <b>TV Mode</b> on Home for larger covers and titles on wider
        screens. The featured game is the most recent game in Continue playing
        or another visible Home game. Choose <b>Resume</b> or <b>Play</b> to
        launch it. Choose <b>Details</b> to inspect the game first.
      </p>
      <p>
        Use the D-pad or left stick to move between game rows and the featured
        game actions. Continue playing and Recently added come first. Switch
        back to Classic Arcade to edit or restore your custom row order.
      </p>
      <h3 id="game-discovery">Game Discovery</h3>
      <p>
        Four rows help you find games from your library. Move them or turn them
        off under <b>Reorder home rows</b>. Each row shows up to eight available
        games on supported platforms.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>Hidden Gems</b>: games rated at least 80 out of 100 with no
          recorded play history on your account.
        </li>
        <li>
          <b>Forgotten Favorites</b>: favorites last played at least 30 days
          ago, oldest play date first.
        </li>
        <li>
          <b>RetroAchievements Discovery</b>: a random sample of games whose
          files have a verified RetroAchievements hash and achievement set.
        </li>
        <li>
          <b>Random ROM Hacks</b>: random games classified as hacks in your
          library.
        </li>
      </ul>
      <p>
        Reopen Home for fresh samples. Empty rows stay hidden. Use the Want to
        play bookmark on any card to save it for later. Recommended for you
        remains based on your play history.
      </p>
      <h3 id="home-layouts-banner">The Cinema banner</h3>
      <ul class="r-guide__list">
        <li>
          Cinema Mode shows one game at a time on a big banner, with the same
          wide background picture its game page uses and its console's logo next
          to the console name. Press the banner to open the game.
        </li>
        <li>
          The banner moves on to the next game <b>every 10 seconds</b>. Use the
          arrows next to the layout buttons to go back or forward yourself.
        </li>
        <li>
          To change the speed, open <b>Rotate banner</b> and pick a time from 5
          seconds to 10 minutes. Pick <b>Off</b> to stop it moving. Your choice
          is saved for your account on this device. Cover Flow uses the same
          setting.
        </li>
        <li>
          It waits while your mouse is over the banner or you have selected it,
          while offscreen, and while RomKing is in a hidden tab.
        </li>
      </ul>
      <p>Game covers in rows fade in without the blur effect.</p>
      <p>TV Mode, Classic and Handheld skip extra Cinema library requests.</p>
      <h3 id="home-layouts-order">Pick the order</h3>
      <p>
        Open <b>Order</b> above the banner to choose which games it shows. Your
        choice is saved for your account on this device, and Cover Flow uses it
        too.
      </p>
      <ul class="r-guide__list">
        <li>
          <b>Picked for you</b> (the start): games you are playing, picks for
          you and new arrivals.
        </li>
        <li>
          <b>Random</b>: a fresh mix from your whole library each time you open
          the home screen.
        </li>
        <li>
          <b>Release date, oldest first</b> or <b>newest first</b>: walk through
          gaming history in order. Games with no known date come last.
        </li>
        <li>
          <b>Recently added</b>, <b>Recently played</b>, <b>A to Z</b> and
          <b>Top rated</b>.
        </li>
        <li><b>Continue playing</b>: follow your Continue playing row.</li>
        <li>
          <b>Favorites</b>: see up to 30 of your favorite games in alphabetical
          order, including games with no matched metadata. If your list is
          empty, the banner stays empty.
        </li>
        <li>
          <b>Want to play</b>: rotate up to 30 bookmarked games, including
          unmatched games, in alphabetical order. Reopen Home to refresh.
        </li>
        <li>
          <b>RetroAchievements only</b>: a random selection of games with a
          verified RetroAchievements hash and an achievement set. If no matches
          are found, the banner stays empty instead of showing other games.
        </li>
        <li>
          No wide picture for a game? A screenshot is shown sharp on the right
          instead. You can add your own background with
          <a href="#artwork-studio">Artwork Studio</a> on the game's Media tab.
        </li>
      </ul>
      <figure>
        <img
          :src="img('cinema-continue')"
          alt="Cinema Mode banner on Home with the order set to Continue playing"
          loading="lazy"
        />
        <figcaption>
          Cinema Mode with the order set to <b>Continue playing</b>.
        </figcaption>
      </figure>
    </section>

    <section id="look" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🖼️</span> Borders & CRT look</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Many games are framed by a <b>border</b> (like the edges of the original
        console), and you can switch on an old-TV <b>CRT</b> look with
        scanlines.
      </p>
      <p>Lots of games have more than one border to choose from:</p>
      <ul class="r-guide__list">
        <li>
          <b>Game art</b> and <b>console art</b> made for that game (the console
          style shows the box and disc), plus the platform's own frames in
          several styles and colours.
        </li>
        <li>
          <b>Before you play:</b> on the game's page, under <b>Border</b>, tap
          the one you like (or <b>No border</b>). The play screen has the same
          choice in its settings.
        </li>
        <li>
          <b>See it bigger first:</b> hover over a border with the mouse, or
          press and hold it on a phone or tablet. Letting go closes the preview
          without picking it.
        </li>
        <li>
          <b>While you play in the browser:</b> press the <b>Border</b> button
          in the game's menu bar to step through them; the name shows at the
          top.
        </li>
        <li>
          <b>While you stream:</b> the <b>Border</b> button at the top left
          opens the list; the CRT button sits next to it.
        </li>
        <li>
          Borders work on every streamed system, <b>PlayStation 2</b> and
          GameCube included. (The CRT look is for the older systems only.)
        </li>
        <li>
          Some borders show a whole console with a small screen (like
          <b>Plain (Nosh01)</b>). The game shrinks to fit that screen, so the
          border never covers it.
        </li>
        <li>
          Your pick is saved per game on your account, so it follows you to
          other devices and to streams.
        </li>
        <li>
          On phones and tablets the browser player plays without a border, so it
          never covers the on-screen buttons.
        </li>
      </ul>
      <h3 id="glow">✨ Glow around the game</h3>
      <p>
        When a streamed game does not fill your screen, the black bars at the
        sides (or top and bottom) can glow with the game's own colours instead,
        like a TV with lights behind it. The glow follows the game as it plays.
        The game picture itself does not change: only the empty bars do.
      </p>
      <figure>
        <img
          :src="img('glow-off')"
          alt="A game with plain black bars on the left and right"
          loading="lazy"
        />
        <figcaption>Glow off: plain black bars beside the game.</figcaption>
      </figure>
      <figure>
        <img
          :src="img('glow-on')"
          alt="The same game with the side bars filled by a soft, blurred copy of its colours"
          loading="lazy"
        />
        <figcaption>
          Glow on: the same bars are filled with a soft, blurred copy of the
          game's colours.
        </figcaption>
      </figure>
      <ul class="r-guide__list">
        <li>
          Press <b>✨ Glow</b> at the top left of the stream. Press it again to
          turn it off.
        </li>
        <li>
          It is remembered for that game on this device, so it comes back by
          itself next time.
        </li>
        <li>
          It only changes what your screen shows: other players and watchers
          choose for themselves.
        </li>
        <li>
          <b>Pressed Glow and nothing changed?</b> A border is on. The border
          already fills those side bars and sits on top of the glow, so you
          cannot see both. Turn <b>Border</b> off to see Glow.
        </li>
      </ul>
      <h3 id="artwork-studio">Artwork Studio (editors)</h3>
      <ul class="r-guide__list">
        <li>
          On a game's page, open <b>Media</b> › <b>Artwork</b> and press
          <b>Artwork Studio</b>. Each picture shows where it came from and a
          quality check: <i>Sharp</i>, <i>Fine</i> or <i>Low resolution</i>, and
          a note when its shape will not fit.
        </li>
        <li>
          <b>Try a new cover</b>: upload one, search, or paste a link. You see
          it on a game card and the game page first, and nothing changes until
          you press <b>Use this cover</b>. Your cover is then kept when scans
          run.
        </li>
        <li>
          <b>Previous covers</b>: the last five covers you replace are kept.
          Press <b>Restore</b> to bring one back; the cover it replaces is kept
          too.
        </li>
      </ul>
    </section>

    <section id="memories" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">📸</span> Memories</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Memories keeps every screenshot you take, from every game, on one page.
        Open it from your avatar menu (top right), then <b>Memories</b>.
      </p>
      <h3 id="memories-take">Take a picture</h3>
      <ul class="r-guide__list">
        <li>
          While a game streams, press <b>📸</b> in the row of buttons at the top
          left. RomKing saves what is on screen and says
          <b>Saved to Memories</b>. Players and watchers can both do this.
        </li>
        <li>
          If the 📸 button flashes red, the picture could not be taken. Wait a
          moment for the game to show and press it again.
        </li>
        <li>
          To keep your best moments without trying, open Memories and tick
          <b>Save a picture when I unlock an achievement</b>. Each unlock in a
          streamed game then saves a picture with the achievement's name. This
          is set per device and is off until you turn it on.
        </li>
        <li>Screenshots you add on a game's <b>Media</b> tab show here too.</li>
      </ul>
      <h3 id="memories-where">Where your picture goes</h3>
      <ul class="r-guide__list">
        <li>
          <b>Streaming</b> (📸 button): the picture goes to <b>Memories</b>.
          Open it from your avatar menu (top right) › <b>Memories</b>; the
          newest picture is first.
        </li>
        <li>
          <b>Playing in the browser</b> (the game menu's
          <b>Take Screenshot</b>): the picture downloads to your device and is
          also added to the game's page under <b>Media</b> ›
          <b>Screenshots</b> › <b>My screenshots</b>, so it shows in Memories
          too. If the game had no cover, the picture becomes its cover.
        </li>
        <li>
          Pictures are private until you press
          <b>Share with the community</b>.
        </li>
      </ul>
      <figure>
        <img
          :src="img('memories')"
          alt="The Memories page with a grid of game pictures, newest first"
          loading="lazy"
        />
        <figcaption>Memories: every picture you take, newest first.</figcaption>
      </figure>
      <figure>
        <img
          :src="img('game-screenshots')"
          alt="A game's Media tab open on Screenshots, showing saved pictures"
          loading="lazy"
        />
        <figcaption>
          The same pictures on the game's page: Media › Screenshots › My
          screenshots.
        </figcaption>
      </figure>

      <h3 id="memories-browse">Find and share them</h3>
      <ul class="r-guide__list">
        <li>
          <b>Mine</b> shows your own pictures. <b>Community</b> shows the ones
          other players shared.
        </li>
        <li>
          Filter by platform, by type (stream captures or achievement moments),
          by date, or tick <b>Favorites only</b>. Press a game's name on a
          picture to open the game, or <b>Only this game</b> in the viewer.
        </li>
        <li>
          Press a picture to see it full screen. Use the arrows, the arrow keys
          or a swipe to move between pictures. <b>Star</b> marks a favourite,
          <b>Download</b> saves a copy.
        </li>
        <li>
          Your pictures are private. Press <b>Share with the community</b> on
          one to let other players see it, and <b>Make private</b> to take it
          back. Games hidden from someone stay hidden in Memories too.
        </li>
      </ul>
    </section>

    <section id="music" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🎵</span> Theme music</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li>
          Like Plex, a game's page plays its <b>theme song once</b> when you
          open it. Switching to another tab and back won't start it again; leave
          the game's page and come back to hear it again.
        </li>
        <li>
          The <b>🎵 button</b> mutes it; the <b>list button</b> next to it picks
          another song: the game's theme songs first, then its soundtrack.
        </li>
        <li>
          A game can have <b>several theme songs</b> (up to 10). Open the game's
          <b>Media</b> tab, then <b>Theme music</b>: every song is listed with a
          player, <b>Add theme song</b> adds more, and <b>Remove</b> takes one
          away. Song names show as you uploaded them.
        </li>
        <li>
          <b>Random</b>: with two or more theme songs, open the list button on
          the game's page and pick <b>Random theme song</b>. Each visit then
          plays one of them at random. It still plays only once per visit. Try
          it on <b>NBA Street Vol. 2</b>.
        </li>
        <li>
          Picking a song, or Random, in the list counts for that game only and
          is remembered on that device.
        </li>
        <li>
          For <b>every game</b> at once, go to
          <b>Settings › User interface</b> › <b>Several theme songs</b>:
          <i>Play the first one</i> or <i>Play one at random</i>. A game's own
          pick still wins.
        </li>
        <li>Theme music can also be turned off or made quieter there.</li>
      </ul>
    </section>

    <section id="phone" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">📱</span> Phones & tablets</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li>
          Installed RomKing as an app (Edge or Chrome <b>Install app</b>, or
          <b>Add to Home Screen</b>)? The app window has no browser bar, so
          RomKing shows its own <b>← Back</b> and <b>⟳ Reload</b> buttons next
          to the logo.
        </li>
        <li>
          Every game has a <b>QR code</b> button: scan it with your phone to
          open that game there.
        </li>
        <li>
          Turn your phone sideways for the biggest picture. Portrait works too.
        </li>
        <li>
          While streaming, tap the small tab at the top of the game, just right
          of the middle, for the bar with <b>Save &amp; exit</b>,
          <b>Swap disc</b> and the rest.
        </li>
        <li>
          Pokémon HeartGold and SoulSilver also come as
          <b>"(1 Screen)"</b> versions that put menus and battles on the top
          screen, so the game fills your phone. Press <b>L + R</b> together to
          peek at the bottom screen.
        </li>
        <li>
          At home? If RomKing offers a faster home-network address, take it:
          games run smoother.
        </li>
      </ul>
      <div class="r-guide__pair">
        <figure class="r-guide__phone">
          <img
            :src="img('phone-stream')"
            alt="Stream setup on a phone"
            loading="lazy"
          />
          <figcaption>Stream setup on a phone.</figcaption>
        </figure>
        <figure>
          <img :src="img('qr')" alt="QR code" loading="lazy" />
          <figcaption>
            The QR code button opens the game on your phone.
          </figcaption>
        </figure>
      </div>
    </section>

    <section id="offline" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">📥</span> Offline play</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <p>
        Going on a trip, or the internet is down? Download a game to the device
        you play on and it works with no connection to RomKing at all.
      </p>
      <ol class="r-guide__steps">
        <li>
          Open the game's page, open its <b>⋮</b> menu and choose
          <b>Download for offline play</b>. Do this while you're online and stay
          on the page until it says the game is ready.
        </li>
        <li>
          Find your downloads under your profile picture ›
          <b>Downloaded games</b>. When RomKing can't reach the server, the
          offline bar at the top also has a <b>Downloaded games</b> button.
        </li>
        <li>Tap <b>Play</b> there. No internet needed.</li>
        <li>
          Saves you make offline stay on that device and are sent to RomKing by
          themselves the next time you're online. Next time you play offline,
          the game picks up from your newest save.
        </li>
      </ol>
      <ul class="r-guide__list">
        <li>
          <b>Which games?</b> Games that play in the browser: NES, SNES, Game
          Boy, GBA, Genesis, N64, PlayStation, DS and similar. Streamed games
          (PlayStation 2, GameCube, Wii, Dreamcast…) need the server, so they
          can't be downloaded.
        </li>
        <li>
          <b>Multi-disc games:</b> start the disc you want once before you
          download, because the download takes the disc you used last.
        </li>
        <li><b>Achievements</b> don't unlock while you're offline.</li>
        <li>
          <b>iPhone and iPad:</b> add RomKing to your Home Screen (Share › Add
          to Home Screen) and open it from there, so Safari keeps your
          downloads.
        </li>
        <li>
          Offline play needs the normal secure RomKing address (the one starting
          with <i>https</i>). The Downloaded games page shows how much space is
          used; tap <b>Remove</b> on games you've finished. Removing a game
          never deletes your saves.
        </li>
      </ul>
    </section>

    <section id="help" class="r-guide__section">
      <header class="r-guide__section-head">
        <h2><span aria-hidden="true">🛟</span> Something not working?</h2>
        <a href="#contents" class="r-guide__back">↑ Contents</a>
      </header>
      <ul class="r-guide__list">
        <li>
          <b>Page looks old or broken</b>: refresh it (on a computer
          <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>R</kbd>).
        </li>
        <li>
          <b>On-screen buttons don't respond</b>: tap <b>Size</b> until it says
          M or L.
        </li>
        <li>
          <b>Stream is laggy</b>: choose <b>Smooth</b> quality, or move closer
          to the Wi-Fi.
        </li>
        <li>
          <b>Can't get out of a game</b>: press <kbd>Esc</kbd> twice, or hold
          <b>Select + Start</b>.
        </li>
        <li>Still stuck? Ask the server owner.</li>
      </ul>
    </section>

    <div ref="endMarker" class="r-guide__end" aria-hidden="true" />

    <div
      v-if="mustReadGuide"
      class="r-guide__gate"
      role="region"
      aria-label="Confirm you read the guide"
    >
      <div class="r-guide__gate-text">
        <b>👋 Welcome to RomKing!</b>
        <span>
          {{
            reachedEnd
              ? "Thanks for reading. Confirm below to start playing."
              : "Please read through the guide first. Scroll to the end to continue."
          }}
        </span>
      </div>
      <div class="r-guide__gate-actions">
        <RCheckbox
          v-model="confirmed"
          :disabled="!reachedEnd"
          label="I've read the RomKing guide"
        />
        <RButton
          variant="flat"
          :disabled="!confirmed"
          prepend-icon="mdi-arrow-right"
          @click="finish"
        >
          Continue to RomKing
        </RButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
.r-guide {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px 16px 160px;
  color: var(--r-color-fg);
}
.r-guide__hero {
  margin-bottom: 28px;
}
.r-guide__eyebrow {
  margin: 0 0 4px;
  color: var(--r-color-brand-primary);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.r-guide__title {
  margin: 0 0 8px;
  font-size: clamp(26px, 5vw, 36px);
  text-wrap: balance;
}
.r-guide__lead {
  max-width: 62ch;
  margin: 0 0 18px;
  color: var(--r-color-fg-secondary);
  font-size: 15px;
  line-height: 1.6;
}
.r-guide__toc {
  padding: 16px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 14px;
  background: var(--r-color-panel);
  scroll-margin-top: 80px;
}
.r-guide__toc-title {
  margin: 0 0 12px;
  font-size: 19px;
}
.r-guide__toc-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: toc;
}
.r-guide__toc-list li {
  counter-increment: toc;
}
.r-guide__toc-link {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 100%;
  min-height: 48px;
  padding: 8px 10px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 10px;
  color: var(--r-color-fg);
  text-decoration: none;
}
.r-guide__toc-link::before {
  min-width: 1.6em;
  color: var(--r-color-brand-primary);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  content: counter(toc) ".";
}
.r-guide__toc-link:hover,
.r-guide__toc-link:focus-visible {
  border-color: var(--r-color-brand-primary);
}
.r-guide__toc-emoji {
  font-size: 18px;
}
.r-guide__toc-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.r-guide__toc-text b {
  font-size: 14px;
}
.r-guide__toc-text span {
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
.r-guide__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.r-guide .r-guide__back {
  flex: none;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  text-decoration: none;
}
.r-guide .r-guide__back:hover,
.r-guide .r-guide__back:focus-visible {
  color: var(--r-color-brand-primary);
}
.r-guide__section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 20px;
  padding: 20px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 14px;
  background: var(--r-color-panel);
  scroll-margin-top: 80px;
}
.r-guide__section h2 {
  margin: 0;
  font-size: 21px;
}
.r-guide__section h3 {
  margin: 8px 0 0;
  font-size: 17px;
}
.r-guide__section p {
  max-width: 70ch;
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 15px;
  line-height: 1.6;
}
.r-guide__section b {
  color: var(--r-color-fg);
}
.r-guide__list,
.r-guide__steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 72ch;
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 15px;
  line-height: 1.55;
}
.r-guide__list {
  padding: 0;
  list-style: none;
}
.r-guide__list li {
  position: relative;
  padding-left: 18px;
}
.r-guide__list li::before {
  position: absolute;
  top: 0.62em;
  left: 2px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--r-color-brand-primary);
  content: "";
}
.r-guide__quick {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
  counter-reset: quick;
}
.r-guide__quick li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 12px;
  background: var(--r-color-panel);
  counter-increment: quick;
}
.r-guide__quick li b {
  font-size: 15px;
}
.r-guide__quick li b::before {
  margin-right: 6px;
  color: var(--r-color-brand-primary);
  content: counter(quick) ".";
}
.r-guide__quick li span:last-child {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  line-height: 1.45;
}
.r-guide__quick-emoji {
  font-size: 22px;
}
.r-guide__steps {
  padding-left: 22px;
  list-style: decimal;
}
.r-guide__tip {
  padding: 10px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--r-color-brand-primary) 12%, transparent);
}
.r-guide__video {
  width: 100%;
  max-width: 640px;
  aspect-ratio: 16 / 9;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 10px;
  overflow: hidden;
}
.r-guide__video iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
.r-guide figure {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 4px 0 0;
}
.r-guide figure img {
  display: block;
  width: auto;
  max-width: 100%;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 10px;
}
.r-guide figcaption {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-guide .r-guide__phone img {
  width: 100%;
  max-width: 300px;
}
.r-guide__pair {
  display: grid;
  grid-template-columns: minmax(0, 320px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.r-guide__cheat-manifest {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.r-guide kbd {
  padding: 1px 6px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 4px;
  font-size: 12px;
}
.r-guide a:not(.r-guide__toc-link, .r-guide__back) {
  color: var(--r-color-brand-primary);
}
.r-guide__end {
  height: 1px;
}
.r-guide__gate {
  position: fixed;
  right: max(16px, var(--r-safe-r));
  bottom: calc(var(--r-bottom-nav-h, 0px) + 12px + var(--r-safe-b));
  left: max(16px, var(--r-safe-l));
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
  max-width: 928px;
  margin: 0 auto;
  padding: 14px 18px;
  border: 1px solid var(--r-color-brand-primary);
  border-radius: 14px;
  background: var(--r-color-panel);
  box-shadow: 0 10px 30px var(--r-color-overlay-scrim-strong);
}
.r-guide__gate-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-size: 14px;
}
.r-guide__gate-text span {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-guide__gate-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
html[data-bp~="xs"] .r-guide__quick {
  grid-template-columns: minmax(0, 1fr);
}
html[data-bp~="md-and-down"] .r-guide__toc-list {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
html[data-bp~="xs"] .r-guide__toc-list {
  grid-template-columns: minmax(0, 1fr);
}
html[data-bp~="xs"] .r-guide__pair {
  grid-template-columns: minmax(0, 1fr);
}
html[data-bp~="xs"] .r-guide__section {
  padding: 16px;
}
</style>
