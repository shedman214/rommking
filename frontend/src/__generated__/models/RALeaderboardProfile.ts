/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { RALeaderboardRecentGame } from './RALeaderboardRecentGame';
/**
 * The player's public RetroAchievements profile, as of their last sync.
 */
export type RALeaderboardProfile = {
    user: string;
    profile_url: string;
    user_pic_url: (string | null);
    member_since: (string | null);
    points_softcore: number;
    points_hardcore: number;
    true_points: number;
    rich_presence: (string | null);
    rich_presence_date: (string | null);
    status: (string | null);
    motto: (string | null);
    recently_played?: Array<RALeaderboardRecentGame>;
    rank?: (number | null);
    total_ranked?: (number | null);
};

