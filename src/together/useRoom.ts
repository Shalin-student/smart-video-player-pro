import { useSyncExternalStore } from 'react';
import type { AnyRoom, RoomView } from './Room';

export const useRoom = (room: AnyRoom): RoomView => useSyncExternalStore(room.subscribe, room.getView);

const never = () => () => {};
/** A friend has something on the picture. Then nothing may lie on it. */
export const useFriendsDraw = (room: AnyRoom | null): boolean =>
  useSyncExternalStore(room ? room.board.watch : never, () => room !== null && room.board.isUsed);
/** Only one part of it: the rest changes several times in a second. Null without a room. */
export function useRoomPart<T>(room: AnyRoom | null, pick: (view: RoomView) => T): T | null {
  return useSyncExternalStore(room?.subscribe ?? never, () => (room ? pick(room.getView()) : null));
}
