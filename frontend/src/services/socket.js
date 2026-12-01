import { io } from 'socket.io-client';

// In dev, connect straight to the backend instead of through the Vite WebSocket proxy (more reliable).
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:4000` : '/');

let socket = null;
export function getSocket(token) {
  if (socket && socket.auth?.token !== token) { socket.disconnect(); socket = null; }
  if (!socket) socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'], reconnection: true });
  else if (socket.disconnected) socket.connect(); // re-open a socket that was closed manually
  return socket;
}
export function closeSocket() { socket?.disconnect(); socket = null; }
