/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { RALeaderboardProfile } from './RALeaderboardProfile';
import type { RALeaderboardUnlock } from './RALeaderboardUnlock';
export type RALeaderboardRow = {
    user_id: number;
    username: string;
    avatar_path: string;
    is_me: boolean;
    unlocks_week?: number;
    unlocks_month: number;
    unlocks_total: number;
    unlocks_hardcore: number;
    games: number;
    beaten: number;
    mastered: number;
    last_unlock: (string | null);
    recent?: Array<RALeaderboardUnlock>;
    ra?: (RALeaderboardProfile | null);
};

