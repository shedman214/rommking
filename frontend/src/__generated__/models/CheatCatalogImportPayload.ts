/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { CheatCatalogImportItem } from './CheatCatalogImportItem';
export type CheatCatalogImportPayload = {
    file_id: number;
    file_sha1: string;
    license: 'CC0-1.0' | 'CC-BY-4.0' | 'CC-BY-SA-4.0';
    source: string;
    attribution_confirmed: boolean;
    entries: Array<CheatCatalogImportItem>;
};

