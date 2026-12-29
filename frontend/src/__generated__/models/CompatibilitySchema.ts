/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LaunchSchema } from './LaunchSchema';
export type CompatibilitySchema = {
    achievements: 'supported' | 'linked' | 'none';
    bios: 'ok' | 'missing' | 'not_needed';
    last_launch: (LaunchSchema | null);
};

