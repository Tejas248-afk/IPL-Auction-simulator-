import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { api, errMsg } from '../../services/api.js';

const TOKEN_KEY = 'ipl_auction_token';
const USER_KEY = 'ipl_auction_user';
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const storedUser = (() => { try { return JSON.parse(read(USER_KEY)); } catch { return null; } })();

export const login = createAsyncThunk('auth/login', async (body, { rejectWithValue }) => {
  try { return (await api.post('/auth/login', body)).data; } catch (e) { return rejectWithValue(errMsg(e)); }
});
export const register = createAsyncThunk('auth/register', async (body, { rejectWithValue }) => {
  try { return (await api.post('/auth/register', body)).data; } catch (e) { return rejectWithValue(errMsg(e)); }
});
export const fetchMe = createAsyncThunk('auth/me', async (_, { rejectWithValue }) => {
  try { return (await api.get('/auth/me')).data; } catch (e) { return rejectWithValue(errMsg(e)); }
});

function persist(token, user) {
  try {
    if (token) { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)); } else { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); }
  } catch { /* storage unavailable */ }
}

const slice = createSlice({
  name: 'auth',
  initialState: { token: read(TOKEN_KEY), user: storedUser, status: 'idle', error: null },
  reducers: {
    logout(state) { state.token = null; state.user = null; persist(null); },
    clearError(state) { state.error = null; },
  },
  extraReducers: (b) => {
    const pending = (s) => { s.status = 'loading'; s.error = null; };
    const done = (s, a) => { s.status = 'idle'; s.token = a.payload.token; s.user = a.payload.user; persist(a.payload.token, a.payload.user); };
    const fail = (s, a) => { s.status = 'idle'; s.error = a.payload; };
    b.addCase(login.pending, pending).addCase(login.fulfilled, done).addCase(login.rejected, fail)
      .addCase(register.pending, pending).addCase(register.fulfilled, done).addCase(register.rejected, fail)
      .addCase(fetchMe.fulfilled, (s, a) => { s.user = a.payload.user; persist(s.token, a.payload.user); });
  },
});
export const { logout, clearError } = slice.actions;
export const getStoredToken = () => read(TOKEN_KEY);
export default slice.reducer;
