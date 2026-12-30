/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export type CheatCatalogPayload = {
    file_id: number;
    file_sha1: string;
    title: string;
    code: string;
    category?: string;
    format: 'button-combination' | 'game-genie' | 'gameshark' | 'action-replay' | 'codebreaker' | 'other';
    source: string;
};

