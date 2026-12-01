import { useEffect } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import AppLayout from './layouts/AppLayout.jsx';
import { ProtectedRoute, AdminRoute, GuestRoute } from './components/RouteGuards.jsx';
import { fetchMe, logout } from './features/auth/authSlice.js';
import { setUnauthorizedHandler } from './services/api.js';
import Landing from './pages/Landing.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import TeamSelect from './pages/TeamSelect.jsx';
import AuctionConfig from './pages/AuctionConfig.jsx';
import LiveAuction from './pages/LiveAuction.jsx';
import MySquad from './pages/MySquad.jsx';
import AllTeams from './pages/AllTeams.jsx';
import Players from './pages/Players.jsx';
import PlayerDetail from './pages/PlayerDetail.jsx';
import Results from './pages/Results.jsx';
import Rankings from './pages/Rankings.jsx';
import BestXI from './pages/BestXI.jsx';
import AuctionHistory from './pages/AuctionHistory.jsx';
import AuctionLog from './pages/AuctionLog.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import AdminPlayers from './pages/admin/AdminPlayers.jsx';
import AdminSettings from './pages/admin/AdminSettings.jsx';
import NotFound from './pages/NotFound.jsx';
import JoinRoom from './pages/JoinRoom.jsx';
import SeasonHub from './pages/season/SeasonHub.jsx';
import MatchCenter from './pages/season/MatchCenter.jsx';
import SeasonSquad from './pages/season/SeasonSquad.jsx';
import Career from './pages/season/Career.jsx';
import SeasonLauncher from './pages/season/SeasonLauncher.jsx';

export default function App() {
  const dispatch = useDispatch();
  const nav = useNavigate();
  const token = useSelector((s) => s.auth.token);
  useEffect(() => { setUnauthorizedHandler(() => { dispatch(logout()); nav('/login'); }); }, [dispatch, nav]);
  useEffect(() => { if (token) dispatch(fetchMe()); }, [token, dispatch]);

  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
      <Route path="/register" element={<GuestRoute><Register /></GuestRoute>} />
      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/new" element={<TeamSelect />} />
        <Route path="/new/:teamCode" element={<AuctionConfig />} />
        <Route path="/auction/:id" element={<LiveAuction />} />
        <Route path="/auction/:id/squad" element={<MySquad />} />
        <Route path="/auction/:id/teams" element={<AllTeams />} />
        <Route path="/auction/:id/results" element={<Results />} />
        <Route path="/auction/:id/rankings" element={<Rankings />} />
        <Route path="/auction/:id/xi" element={<BestXI />} />
        <Route path="/auction/:id/history" element={<AuctionLog />} />
        <Route path="/auction/:id/season" element={<SeasonLauncher />} />
        <Route path="/season/:id" element={<SeasonHub />} />
        <Route path="/season/:id/match/:fid" element={<MatchCenter />} />
        <Route path="/season/:id/squad" element={<SeasonSquad />} />
        <Route path="/career" element={<Career />} />
        <Route path="/join" element={<JoinRoom />} />
        <Route path="/join/:code" element={<JoinRoom />} />
        <Route path="/players" element={<Players />} />
        <Route path="/players/:id" element={<PlayerDetail />} />
        <Route path="/history" element={<AuctionHistory />} />
        <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/admin/players" element={<AdminRoute><AdminPlayers /></AdminRoute>} />
        <Route path="/admin/settings" element={<AdminRoute><AdminSettings /></AdminRoute>} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
