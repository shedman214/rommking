/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { PresenceAchievementsSchema } from './PresenceAchievementsSchema';
/**
 * rommking: what the caller is playing right now, for Discord Rich Presence.
 *
 * Only ever the caller's own session. `playing` is false when nothing runs.
 */
export type PresenceSchema = {
    playing: boolean;
    rom_id?: (number | null);
    rom_name?: string;
    platform_name?: string;
    platform_slug?: string;
    /**
     * When this session started (ISO 8601).
     */
    started_at?: string;
    /**
     * True when the game streams from the server, false when it runs on the device.
     */
    streaming?: boolean;
    /**
     * The game's public RetroAchievements icon, or empty when it has none.
     */
    game_icon_url?: string;
    achievements?: (PresenceAchievementsSchema | null);
};

