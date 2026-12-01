import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { getSocket } from '../services/socket.js';
import { setLive, setConnected, setEvent, resetLive } from '../features/auction/auctionSlice.js';
import { api } from '../services/api.js';

/** Joins the auction room and keeps Redux in sync with the server snapshot. */
export function useAuctionSocket(auctionId) {
  const dispatch = useDispatch();
  const token = useSelector((s) => s.auth.token);
  const connected = useSelector((s) => s.auction.connected);

  useEffect(() => {
    if (!auctionId || !token) return undefined;
    dispatch(resetLive());
    let cancelled = false;
    api.get(`/auctions/${auctionId}/state`).then((r) => { if (!cancelled) dispatch(setLive(r.data.state)); }).catch(() => {});
    const socket = getSocket(token);
    const id = Number(auctionId);
    const join = () => socket.emit('auction:join', { auctionId: id }, () => {});
    const onState = (s) => { if (s.auctionId === id) dispatch(setLive(s)); };
    const onEvent = (e) => dispatch(setEvent(e));
    const onConnect = () => { dispatch(setConnected(true)); join(); };
    const onDisconnect = () => dispatch(setConnected(false));
    socket.on('connect', onConnect); socket.on('disconnect', onDisconnect);
    socket.on('auction:state', onState); socket.on('auction:event', onEvent);
    if (socket.connected) onConnect();
    return () => {
      cancelled = true;
      socket.off('connect', onConnect); socket.off('disconnect', onDisconnect);
      socket.off('auction:state', onState); socket.off('auction:event', onEvent);
      // Leave the room but keep the shared connection open (React StrictMode re-runs effects in dev).
      if (socket.connected) socket.emit('auction:leave', { auctionId: id });
    };
  }, [auctionId, token, dispatch]);

  // Fallback: poll the snapshot while the socket is down, so the screen never freezes.
  useEffect(() => {
    if (!auctionId || connected) return undefined;
    const t = setInterval(() => { api.get(`/auctions/${auctionId}/state`).then((r) => dispatch(setLive(r.data.state))).catch(() => {}); }, 1500);
    return () => clearInterval(t);
  }, [auctionId, connected, dispatch]);
}
