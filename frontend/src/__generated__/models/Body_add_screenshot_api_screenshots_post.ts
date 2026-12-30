/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export type Body_add_screenshot_api_screenshots_post = {
    /**
     * Screenshot file to upload.
     */
    screenshotFile: Blob;
    /**
     * rommking: how the picture was made, for Memories: "moment" (the stream's capture button) or "achievement" (taken as an achievement unlocked). Leave out for an ordinary upload.
     */
    memory_kind?: (string | null);
    /**
     * rommking: the unlocked achievement's title, for an achievement memory.
     */
    memory_note?: (string | null);
};

