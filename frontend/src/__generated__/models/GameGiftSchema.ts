/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export type GameGiftSchema = {
    id: number;
    rom_id: number;
    name: string;
    sender_id: number;
    sender_name: string;
    recipient_id: number;
    recipient_name: string;
    message: string;
    status: 'pending' | 'accepted' | 'playing' | 'completed' | 'declined';
    created_at: string;
};

