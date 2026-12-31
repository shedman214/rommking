/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export type VersionRow = {
    rom_id: number;
    name: string;
    file_name: string;
    relation: 'this' | 'version' | 'platform';
    platform_id: number;
    platform_name: string;
    platform_slug: string;
    regions: Array<string>;
    languages: Array<string>;
    revision: (string | null);
    version: (string | null);
    size_bytes: number;
    rating: (number | null);
    ra_id: (number | null);
    ra_achievements: (number | null);
    ra_hash_match: boolean;
    verified: boolean;
    play: ('browser' | 'stream' | null);
    is_main: boolean;
    last_played: (string | null);
};

