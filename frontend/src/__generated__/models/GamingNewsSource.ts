/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { GamingNewsArticle } from './GamingNewsArticle';
export type GamingNewsSource = {
    id: string;
    name: string;
    website: string;
    articles: Array<GamingNewsArticle>;
    fetched_at: (string | null);
    stale: boolean;
};

