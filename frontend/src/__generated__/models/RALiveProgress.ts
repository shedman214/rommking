/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { RAEarned } from './RAEarned';
export type RALiveProgress = {
    available: boolean;
    reason?: ('no_account' | 'no_game' | 'unavailable' | null);
    num_achievements?: number;
    num_awarded?: number;
    num_awarded_hardcore?: number;
    completion?: (string | null);
    highest_award_kind?: (string | null);
    earned?: Array<RAEarned>;
};

