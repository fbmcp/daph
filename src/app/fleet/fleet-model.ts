/* The fleet health map: the state of one terminal, colored by how far its last 24 hours are from its own usual day. */

export type FleetState = 'alert' | 'watch' | 'quiet' | 'normal';
