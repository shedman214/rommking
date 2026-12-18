/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export type VirtualCollectionSchema = {
    name: string;
    description: string;
    /**
     * The IDs of the roms in the collection. Roms hidden from the caller are left out.
     */
    rom_ids: Array<number>;
    path_cover_small: (string | null);
    path_cover_large: (string | null);
    /**
     * The small covers of a few of the collection's roms, used to build a collage when `path_cover_small` is empty.
     */
    path_covers_small: Array<string>;
    /**
     * The large covers of a few of the collection's roms, used to build a collage when `path_cover_large` is empty.
     */
    path_covers_large: Array<string>;
    is_public?: boolean;
    is_favorite?: boolean;
    /**
     * Always true.
     */
    is_virtual?: boolean;
    /**
     * True for a smart collection, whose roms are chosen by its filters.
     */
    is_smart?: boolean;
    created_at: string;
    updated_at: string;
    id: string;
    /**
     * The kind of virtual collection: `genre`, `franchise`, `collection`, `mode`, `company`, `publisher` or `developer`.
     */
    type: string;
    /**
     * A logo image for the collection's title, when one is stored.
     */
    path_logo?: (string | null);
    /**
     * The first of `path_backdrops`, kept for older clients.
     */
    path_hero?: (string | null);
    /**
     * Wide background images for the collection's page, uploads first.
     */
    path_backdrops?: Array<string>;
    /**
     * Parallel to `path_backdrops`: an uploaded backdrop's file name (deletable), None for a fetched one.
     */
    backdrop_files?: Array<(string | null)>;
    /**
     * True when the logo is an uploaded one (deletable).
     */
    has_custom_logo?: boolean;
    /**
     * The number of roms in the collection.
     */
    readonly rom_count: number;
};

