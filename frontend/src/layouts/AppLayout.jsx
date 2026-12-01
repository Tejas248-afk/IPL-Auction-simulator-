import { useState } from 'react';
import { Link, NavLink, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Gavel, LayoutDashboard, Users, History, Shield, LogOut, Menu, X, Radio, Trophy, Star, ListOrdered, BarChart3, LogIn, PlusCircle, Crown, CalendarDays } from 'lucide-react';
import { logout } from '../features/auth/authSlice.js';
import { closeSocket } from '../services/socket.js';

const link = ({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'}`;

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gold-300 to-gold-500 text-ink-950"><Gavel size={18} /></div>
      <div className="leading-none"><div className="h-display text-lg font-bold text-white">IPL Auction</div><div className="text-[10px] uppercase tracking-[0.25em] text-slate-500">Simulator</div></div>
    </Link>
  );
}

export default function AppLayout() {
  const user = useSelector((s) => s.auth.user);
  const dispatch = useDispatch();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const m = useMatch('/auction/:id/*');
  const sm = useMatch('/season/:id/*');
  const auctionId = m?.params.id;
  const seasonId = sm?.params.id;
  const doLogout = () => { closeSocket(); dispatch(logout()); nav('/'); };
  const main = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/new?mode=room', label: 'Create room', icon: PlusCircle },
    { to: '/join', label: 'Join room', icon: LogIn },
    { to: '/career', label: 'Career', icon: Crown },
    { to: '/players', label: 'Players', icon: Users },
    { to: '/history', label: 'History', icon: History },
    ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Admin', icon: Shield }] : []),
  ];
  const sub = auctionId ? [
    { to: `/auction/${auctionId}`, label: 'Live', icon: Radio, end: true },
    { to: `/auction/${auctionId}/squad`, label: 'My Squad', icon: Star },
    { to: `/auction/${auctionId}/teams`, label: 'All Teams', icon: Users },
    { to: `/auction/${auctionId}/results`, label: 'Results', icon: Trophy },
    { to: `/auction/${auctionId}/rankings`, label: 'Rankings', icon: BarChart3 },
    { to: `/auction/${auctionId}/xi`, label: 'Best XI', icon: ListOrdered },
    { to: `/auction/${auctionId}/history`, label: 'Log', icon: History },
    { to: `/auction/${auctionId}/season`, label: 'Season', icon: CalendarDays },
  ] : seasonId ? [
    { to: `/season/${seasonId}`, label: 'Season hub', icon: CalendarDays, end: true },
    { to: `/season/${seasonId}/squad`, label: 'Squad & XI', icon: Star },
    { to: '/career', label: 'Career', icon: Crown },
  ] : [];
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {main.map((l) => <NavLink key={l.to} to={l.to} className={link}><l.icon size={16} />{l.label}</NavLink>)}
          </nav>
          <div className="hidden items-center gap-3 md:flex">
            <span className="text-sm text-slate-400">{user?.username}</span>
            <button onClick={doLogout} className="btn-ghost px-3 py-2" title="Log out"><LogOut size={16} /></button>
          </div>
          <button className="md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
        </div>
        {open && (
          <div className="border-t border-white/[0.06] px-4 py-3 md:hidden">
            {main.map((l) => <NavLink key={l.to} to={l.to} onClick={() => setOpen(false)} className={link}><l.icon size={16} />{l.label}</NavLink>)}
            <button onClick={doLogout} className="mt-2 flex items-center gap-2 px-3 py-2 text-sm text-slate-400"><LogOut size={16} /> Log out</button>
          </div>
        )}
        {sub.length > 0 && (
          <div className="border-t border-white/[0.04]">
            <div className="mx-auto flex max-w-[1500px] gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
              {sub.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${isActive ? 'bg-gold-400/15 text-gold-300' : 'text-slate-400 hover:text-slate-200'}`}><l.icon size={14} />{l.label}</NavLink>)}
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 sm:py-8"><Outlet /></main>
    </div>
  );
}
