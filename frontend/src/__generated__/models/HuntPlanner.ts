/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { HuntGame } from './HuntGame';
export type HuntPlanner = {
    ra_username: (string | null);
    synced: boolean;
    started: Array<HuntGame>;
    not_started: Array<HuntGame>;
    not_started_total: number;
    mastered: number;
    beaten: number;
};

