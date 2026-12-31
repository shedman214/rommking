/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { VersionRow } from './VersionRow';
export type VersionCompareSchema = {
    rom_id: number;
    versions: Array<VersionRow>;
    suggested_id: (number | null);
    reasons: Array<'playable' | 'verified' | 'ra_hash' | 'ra_set' | 'english' | 'newest_revision' | 'rating' | 'main'>;
};

