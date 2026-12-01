// Bridges auction runners to Socket.IO rooms without circular imports.
import { getRunner } from '../auction/auctionRunner.js';

let io = null;
export const setIo = (instance) => { io = instance; };
export const roomFor = (auctionId) => `auction:${auctionId}`;
export function runnerFor(auctionId) {
  return getRunner(auctionId, { emit: (event, payload) => io?.to(roomFor(auctionId)).emit(event, payload) });
}
export function roomSize(auctionId) {
  return io?.sockets.adapter.rooms.get(roomFor(auctionId))?.size || 0;
}
