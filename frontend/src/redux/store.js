import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../features/auth/authSlice.js';
import auctionReducer from '../features/auction/auctionSlice.js';

export const store = configureStore({ reducer: { auth: authReducer, auction: auctionReducer } });
