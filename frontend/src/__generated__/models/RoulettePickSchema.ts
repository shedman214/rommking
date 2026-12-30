/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { SimpleRomSchema } from './SimpleRomSchema';
/**
 * One Smart Game Roulette pick and why it was made.
 */
export type RoulettePickSchema = {
    /**
     * The game, or null when nothing matched.
     */
    rom: (SimpleRomSchema | null);
    /**
     * Where the game came from, which is the reason shown with it.
     */
    pool: ('want_to_play' | 'unfinished' | 'never_played' | 'achievements' | 'coop' | 'for_you' | 'genre' | 'random' | null);
    /**
     * For the `genre` pool: the favourite genre the game matches.
     */
    genre?: (string | null);
    /**
     * For the `for_you` pool: the played game that led to the pick.
     */
    seed_rom_name?: (string | null);
};

