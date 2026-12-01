import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { getSocket } from '../services/socket.js';

/** Joins the season room; handlers receive live match balls ('season:match') and table changes ('season:update'). */
export function useSeasonSocket(seasonId, { onMatch, onUpdate } = {}) {
  const token = useSelector((s) => s.auth.token);
  const h = useRef({ onMatch, onUpdate });
  h.current = { onMatch, onUpdate };
  useEffect(() => {
    if (!seasonId || !token) return undefined;
    const socket = getSocket(token);
    const id = Number(seasonId);
    const join = () => socket.emit('season:join', { seasonId: id }, () => {});
    const m = (p) => h.current.onMatch?.(p);
    const u = (p) => { if (p.seasonId === id) h.current.onUpdate?.(p); };
    socket.on('connect', join); socket.on('season:match', m); socket.on('season:update', u);
    if (socket.connected) join();
    return () => {
      socket.off('connect', join); socket.off('season:match', m); socket.off('season:update', u);
      if (socket.connected) socket.emit('season:leave', { seasonId: id });
    };
  }, [seasonId, token]);
}
