// rommking: "Did you know?" facts for the Arcade Press. Each fact names a
// console (platform slug) and, for game facts, a game in the library. Only
// facts whose console the library holds are shown, three per UTC week.
// Every fact is well documented; `link` is its Wikipedia article and `video`
// a YouTube search, so no link depends on one upload staying online.

export interface FunFact {
  id: string;
  platform: string;
  game?: string;
  emoji: string;
  fact: string;
  link: string;
  video: string;
}

const W = "https://en.wikipedia.org/wiki/";

export const FUN_FACTS: readonly FunFact[] = [
  // Consoles
  {
    id: "psx-snes-cd",
    platform: "psx",
    emoji: "💿",
    link: `${W}PlayStation_(console)`,
    video: "Nintendo PlayStation prototype SNES CD",
    fact: "The PlayStation started life as a CD add-on Sony was building with Nintendo for the Super Nintendo. When that deal fell apart, Sony turned it into a console of its own.",
  },
  {
    id: "ps2-best-seller",
    platform: "ps2",
    emoji: "🏆",
    link: `${W}PlayStation_2`,
    video: "PlayStation 2 best selling console history",
    fact: "The PlayStation 2 is one of the best-selling consoles ever, with more than 155 million sold. Its DVD drive made it many families' first DVD player too.",
  },
  {
    id: "gb-gulf-war",
    platform: "gb",
    emoji: "🔥",
    link: `${W}Game_Boy`,
    video: "Gulf War Game Boy Nintendo World Store",
    fact: "A Game Boy that was badly burned in a bombing during the Gulf War still worked. Nintendo put it on display in its New York store, still playing Tetris.",
  },
  {
    id: "atari-ram",
    platform: "atari2600",
    emoji: "🧠",
    link: `${W}Atari_2600`,
    video: "Atari 2600 128 bytes of RAM programming",
    fact: "Atari 2600 games had just 128 bytes of RAM to work with. That is less memory than a single text message holds.",
  },
  {
    id: "atari-et",
    platform: "atari2600",
    emoji: "🏜️",
    link: `${W}Atari_video_game_burial`,
    video: "Atari E.T. landfill excavation 2014",
    fact: "Unsold Atari cartridges, E.T. among them, were buried in a New Mexico landfill in 1983. Diggers found them in 2014, proving the old legend true.",
  },
  {
    id: "genesis-name",
    platform: "genesis",
    emoji: "🌎",
    link: `${W}Sega_Genesis`,
    video: "why is the Mega Drive called Genesis",
    fact: "Everywhere except North America this console is the Mega Drive. Sega used the name Genesis in the US because it could not secure the Mega Drive trademark there.",
  },
  {
    id: "snes-superfx",
    platform: "snes",
    emoji: "🚀",
    link: `${W}Super_FX`,
    video: "Super FX chip explained Star Fox",
    fact: "Some SNES cartridges carried extra chips. Star Fox's Super FX chip was a small 3D graphics processor inside the cartridge, built with Argonaut Software.",
  },
  {
    id: "gba-backwards",
    platform: "gba",
    emoji: "🔁",
    link: `${W}Game_Boy_Advance`,
    video: "Game Boy Advance backwards compatibility how it works",
    fact: "The Game Boy Advance plays original Game Boy and Game Boy Color games because it has the older systems' processor built in alongside its own.",
  },
  {
    id: "nds-third-pillar",
    platform: "nds",
    emoji: "📱",
    link: `${W}Nintendo_DS`,
    video: "Nintendo DS third pillar announcement",
    fact: 'Nintendo first called the DS a "third pillar" next to the GameCube and Game Boy Advance. It went on to sell more than 150 million.',
  },
  {
    id: "gg-tv",
    platform: "gamegear",
    emoji: "📺",
    link: `${W}Game_Gear`,
    video: "Game Gear TV Tuner",
    fact: "With the TV Tuner accessory, a Game Gear could pick up broadcast TV, turning it into a pocket television.",
  },
  {
    id: "ngc-mini-disc",
    platform: "ngc",
    emoji: "📀",
    link: `${W}GameCube`,
    video: "GameCube mini disc format explained",
    fact: "GameCube games came on 8 cm mini discs holding about 1.5 GB, a custom format that also made the console harder to pirate.",
  },
  {
    id: "wii-revolution",
    platform: "wii",
    emoji: "🎳",
    link: `${W}Wii`,
    video: "Nintendo Revolution reveal Wii remote",
    fact: "Before it was the Wii, Nintendo's console was code-named Revolution.",
  },
  {
    id: "3ds-glasses",
    platform: "3ds",
    emoji: "👓",
    link: `${W}Nintendo_3DS`,
    video: "how the Nintendo 3DS 3D screen works parallax barrier",
    fact: "The 3DS shows 3D without glasses: a parallax barrier in the screen sends a slightly different picture to each eye.",
  },
  {
    id: "psp-umd",
    platform: "psp",
    emoji: "🎞️",
    link: `${W}Universal_Media_Disc`,
    video: "PSP UMD movies history",
    fact: "PSP games came on UMD, a small optical disc Sony also used to sell movies for the handheld.",
  },
  {
    id: "ps3-supercomputer",
    platform: "ps3",
    emoji: "🛰️",
    link: `${W}PlayStation_3_cluster`,
    video: "Air Force PS3 supercomputer Condor Cluster",
    fact: "The US Air Force built a supercomputer, the Condor Cluster, out of 1,760 PlayStation 3 consoles.",
  },
  {
    id: "x360-rrod",
    platform: "xbox360",
    emoji: "🔴",
    link: `${W}Xbox_360_technical_problems`,
    video: "Xbox 360 red ring of death history",
    fact: 'The Xbox 360\'s "Red Ring of Death" failures led Microsoft to extend its warranty to three years, at a cost of more than a billion dollars.',
  },
  {
    id: "switch-bitter",
    platform: "switch",
    emoji: "😝",
    link: `${W}Nintendo_Switch`,
    video: "Switch game card bitter taste",
    fact: "Switch game cards are coated with a harmless, very bitter substance so small children spit them out instead of swallowing them.",
  },
  {
    id: "neogeo-arcade",
    platform: "neogeoaes",
    emoji: "🕹️",
    link: `${W}Neo_Geo_(system)`,
    video: "Neo Geo AES arcade at home history",
    fact: "The Neo Geo AES used the same hardware as SNK's arcade machines, so home players got true arcade versions, at a famously high price.",
  },
  {
    id: "32x-saturn",
    platform: "sega32",
    emoji: "🍄",
    link: `${W}32X`,
    video: "Sega 32X history",
    fact: "Sega's 32X add-on for the Genesis came out in North America only months before the Sega Saturn, which left it with a short life.",
  },
  {
    id: "dc-modem",
    platform: "dc",
    emoji: "🌐",
    link: `${W}Dreamcast`,
    video: "Dreamcast online modem history",
    fact: "The Dreamcast shipped with a modem built in, so it could go online out of the box. Its VMU memory card even had its own screen.",
  },
  {
    id: "scumm-name",
    platform: "scummvm",
    emoji: "🗝️",
    link: `${W}SCUMM`,
    video: "SCUMM engine history LucasArts",
    fact: "SCUMM, the engine ScummVM is named after, stands for Script Creation Utility for Maniac Mansion.",
  },
  {
    id: "wiiu-hd",
    platform: "wiiu",
    emoji: "🖥️",
    link: `${W}Wii_U`,
    video: "Wii U GamePad history",
    fact: "The Wii U was Nintendo's first console to output HD graphics, and its GamePad let you keep playing when someone else needed the TV.",
  },

  // Games
  {
    id: "tetris-pack-in",
    platform: "gb",
    game: "Tetris",
    emoji: "🧱",
    link: `${W}Tetris_(Game_Boy_video_game)`,
    video: "Tetris Game Boy pack-in history",
    fact: "Tetris came packed in with the Game Boy in North America and Europe. Its creator, Alexey Pajitnov, received no royalties for years.",
  },
  {
    id: "pokemon-green",
    platform: "gb",
    game: "Pokémon Red Version",
    emoji: "🟢",
    link: `${W}Pokémon_Red,_Blue,_and_Yellow`,
    video: "Pokemon Red and Green Japan original release",
    fact: "In Japan the first Pokémon games were Red and Green. Blue came later there, with updated art, and that version became Red and Blue abroad.",
  },
  {
    id: "kirby-white",
    platform: "gb",
    game: "Kirby's Dream Land",
    emoji: "🩷",
    link: `${W}Kirby%27s_Dream_Land`,
    video: "Kirby white on box art Dream Land",
    fact: "On the North American box of Kirby's Dream Land, Kirby is white, not pink: the Game Boy screen had no colour, so the art played it safe.",
  },
  {
    id: "goldeneye-team",
    platform: "n64",
    game: "GoldenEye 007",
    emoji: "🔫",
    link: `${W}GoldenEye_007_(1997_video_game)`,
    video: "GoldenEye 007 development story Rare",
    fact: "Most of GoldenEye 007's team at Rare had never made a video game before, and the famous multiplayer mode was added late in development.",
  },
  {
    id: "majora-year",
    platform: "n64",
    game: "The Legend of Zelda: Majora's Mask",
    emoji: "🌙",
    link: `${W}The_Legend_of_Zelda:_Majora%27s_Mask`,
    video: "Majora's Mask development one year",
    fact: "Majora's Mask was made in about a year by reusing Ocarina of Time's engine, and it needs the N64 Expansion Pak's extra memory to run.",
  },
  {
    id: "ocarina-ztarget",
    platform: "n64",
    game: "The Legend of Zelda: Ocarina of Time",
    emoji: "🎯",
    link: `${W}The_Legend_of_Zelda:_Ocarina_of_Time`,
    video: "Ocarina of Time Z-targeting history",
    fact: "Ocarina of Time introduced Z-targeting, locking the camera onto an enemy. Many 3D action games still copy the idea.",
  },
  {
    id: "snap-64dd",
    platform: "n64",
    game: "Pokémon Snap",
    emoji: "📸",
    link: `${W}Pokémon_Snap`,
    video: "Pokemon Snap 64DD original plan",
    fact: "Pokémon Snap was first planned for the 64DD, a disk drive add-on for the N64 that never launched outside Japan.",
  },
  {
    id: "smash-dragon-king",
    platform: "n64",
    game: "Super Smash Bros.",
    emoji: "🥊",
    link: `${W}Super_Smash_Bros._(video_game)`,
    video: "Dragon King The Fighting Game Smash prototype",
    fact: "Super Smash Bros. began as a prototype called Dragon King: The Fighting Game, with no Nintendo characters, made by Masahiro Sakurai and Satoru Iwata.",
  },
  {
    id: "chrono-dream-team",
    platform: "snes",
    game: "Chrono Trigger",
    emoji: "⏳",
    link: `${W}Chrono_Trigger`,
    video: "Chrono Trigger dream team history",
    fact: "Chrono Trigger's \"dream team\": Final Fantasy's creator, Dragon Quest's creator and Dragon Ball's artist Akira Toriyama all worked on it.",
  },
  {
    id: "earthbound-stinks",
    platform: "snes",
    game: "EarthBound",
    emoji: "👃",
    link: `${W}EarthBound`,
    video: "EarthBound this game stinks ad campaign",
    fact: 'EarthBound\'s US ads said "This game stinks" and came with scratch-and-sniff cards.',
  },
  {
    id: "starfox-argonaut",
    platform: "snes",
    game: "Star Fox",
    emoji: "🦊",
    link: `${W}Star_Fox_(1993_video_game)`,
    video: "Star Fox Super FX Argonaut history",
    fact: "Star Fox ran on the Super FX chip inside its cartridge, built with the UK studio Argonaut Software to give the SNES polygon 3D.",
  },
  {
    id: "smb3-stage-play",
    platform: "nes",
    game: "Super Mario Bros. 3",
    emoji: "🎭",
    link: `${W}Super_Mario_Bros._3`,
    video: "Super Mario Bros 3 is a stage play Miyamoto",
    fact: "Super Mario Bros. 3 is a stage play: the curtain rises at the start, blocks are bolted to the set and Mario exits behind the scenery at the end of a level.",
  },
  {
    id: "duck-hunt-crt",
    platform: "nes",
    game: "Duck Hunt",
    emoji: "🦆",
    link: `${W}NES_Zapper`,
    video: "how the NES Zapper works",
    fact: "The NES Zapper works by flashing the screen black, then lighting up white boxes where the ducks are. It needs an old CRT TV's timing, so it fails on modern TVs.",
  },
  {
    id: "pacman-puck",
    platform: "nes",
    game: "Pac-Man",
    emoji: "🟡",
    link: `${W}Pac-Man`,
    video: "Puck Man renamed Pac-Man history",
    fact: "Pac-Man was called Puck Man in Japan. It was renamed for the US so vandals could not easily change the P on arcade cabinets.",
  },
  {
    id: "sonic-shoes",
    platform: "genesis",
    game: "Sonic the Hedgehog",
    emoji: "👟",
    link: `${W}Sonic_the_Hedgehog_(character)`,
    video: "Sonic design Michael Jackson shoes Naoto Ohshima",
    fact: "Sonic is blue to match Sega's logo, and his red shoes took inspiration from Michael Jackson's boots and Santa Claus's colours.",
  },
  {
    id: "crash-nickname",
    platform: "psx",
    game: "Crash Bandicoot",
    emoji: "🍑",
    link: `${W}Crash_Bandicoot_(video_game)`,
    video: "Crash Bandicoot Sonic's Ass Game nickname",
    fact: "Naughty Dog's working nickname for Crash Bandicoot was \"Sonic's Ass Game\", because you spend it looking at the hero from behind.",
  },
  {
    id: "spyro-copeland",
    platform: "psx",
    game: "Spyro the Dragon",
    emoji: "🥁",
    link: `${W}Spyro_the_Dragon_(video_game)`,
    video: "Stewart Copeland Spyro soundtrack",
    fact: "Spyro the Dragon's music was composed by Stewart Copeland, the drummer of The Police.",
  },
  {
    id: "mgs-mantis",
    platform: "psx",
    game: "Metal Gear Solid",
    emoji: "🔮",
    link: `${W}Psycho_Mantis`,
    video: "Psycho Mantis memory card controller port 2",
    fact: 'In Metal Gear Solid, Psycho Mantis "reads your mind" by checking your memory card. Plug your controller into port 2 and he cannot predict you. In RomKing, press the Port 1 button at the top left of the stream to move to port 2.',
  },
  {
    id: "ff7-discs",
    platform: "psx",
    game: "Final Fantasy VII",
    emoji: "💽",
    link: `${W}Final_Fantasy_VII`,
    video: "Final Fantasy VII three discs PlayStation move",
    fact: "Final Fantasy VII shipped on three CDs, and it was the series' first game on a Sony console after Square left Nintendo.",
  },
  {
    id: "shenmue-qte",
    platform: "dc",
    game: "Shenmue",
    emoji: "⚡",
    link: `${W}Shenmue`,
    video: "Shenmue quick time event history Yu Suzuki",
    fact: 'Shenmue\'s director, Yu Suzuki, coined the term "quick time event" for its button-prompt action scenes.',
  },
  {
    id: "sotc-48",
    platform: "ps2",
    game: "Shadow of the Colossus",
    emoji: "🗿",
    link: `${W}Shadow_of_the_Colossus`,
    video: "Shadow of the Colossus cut colossi",
    fact: "Shadow of the Colossus has 16 colossi, but early plans had 48. The team cut them down to keep the quality high.",
  },
  {
    id: "ac-nes",
    platform: "ngc",
    game: "Animal Crossing",
    emoji: "🍃",
    link: `${W}Animal_Crossing_(video_game)`,
    video: "Animal Crossing GameCube NES games hidden",
    fact: "Animal Crossing began as an N64 game in Japan. The GameCube version hides playable NES classics you can collect for your house.",
  },
  {
    id: "halo3-day-one",
    platform: "xbox360",
    game: "Halo 3",
    emoji: "🪖",
    link: `${W}Halo_3`,
    video: "Halo 3 launch record sales",
    fact: "Halo 3 made about 170 million dollars in the US on its first day, a record for any entertainment launch at the time.",
  },
  {
    id: "mk8d-seller",
    platform: "switch",
    game: "Mario Kart 8 Deluxe",
    emoji: "🏎️",
    link: `${W}Mario_Kart_8_Deluxe`,
    video: "Mario Kart 8 Deluxe best selling",
    fact: "Mario Kart 8 Deluxe is the best-selling Mario Kart and the best-selling game on the Switch, with over 60 million copies.",
  },
];

/** The Monday (UTC) that starts the week holding `date`, as YYYY-MM-DD. */
export function weekKey(date: Date): string {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * This week's facts: two game facts and one console fact when the library
 * allows, drawn the same way for everyone all week and changing each Monday.
 */
export function factsForWeek(
  facts: readonly FunFact[],
  platforms: ReadonlySet<string>,
  date: Date,
  count = 3,
): FunFact[] {
  const rand = seededRandom(weekKey(date));
  const shuffle = (list: FunFact[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const a = list[i];
      const b = list[j];
      if (a && b) [list[i], list[j]] = [b, a];
    }
    return list;
  };
  const eligible = facts.filter((f) => platforms.has(f.platform));
  const games = shuffle(eligible.filter((f) => f.game));
  const consoles = shuffle(eligible.filter((f) => !f.game));
  const picked = [...games.slice(0, count - 1), ...consoles.slice(0, 1)];
  for (const extra of [...games.slice(count - 1), ...consoles.slice(1)]) {
    if (picked.length >= count) break;
    picked.push(extra);
  }
  return picked.slice(0, count);
}
