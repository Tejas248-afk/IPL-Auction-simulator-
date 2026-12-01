import { createSlice } from '@reduxjs/toolkit';

// Live auction state mirrors the server snapshot – the server is the single source of truth.
const slice = createSlice({
  name: 'auction',
  initialState: { live: null, connected: false, lastEvent: null, clockOffset: 0 },
  reducers: {
    setLive(state, { payload }) { state.live = payload; state.clockOffset = Date.now() - payload.serverNow; state.receivedAt = Date.now(); },
    setConnected(state, { payload }) { state.connected = payload; },
    setEvent(state, { payload }) { state.lastEvent = { ...payload, key: Date.now() + Math.random() }; },
    resetLive(state) { state.live = null; state.lastEvent = null; },
  },
});
export const { setLive, setConnected, setEvent, resetLive } = slice.actions;
export default slice.reducer;
