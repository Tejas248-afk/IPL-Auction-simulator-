import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { motion } from 'framer-motion';
import { Bot, Gavel, Trophy, ListOrdered, ArrowRight, ShieldCheck } from 'lucide-react';
import { Logo } from '../layouts/AppLayout.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import { useApi } from '../hooks/useApi.js';

const FEATURES = [
  { icon: Gavel, title: 'Live, server-run auction', text: 'Player-by-player bidding with a real countdown, bid history, commentary and SOLD/UNSOLD moments.' },
  { icon: Bot, title: 'Nine AI managers', text: 'Each rival franchise has its own bidding personality, squad plan and purse discipline.' },
  { icon: Trophy, title: 'Transparent squad rankings', text: 'A published scoring formula ranks all ten squads and explains every result.' },
  { icon: ListOrdered, title: 'Best playing XI', text: 'Auto-generated XIs with batting order and captaincy – then tweak your own.' },
];

export default function Landing() {
  const token = useSelector((s) => s.auth.token);
  const { data } = useApi('/teams');
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5">
        <Logo />
        <div className="flex gap-2">
          {token ? <Link to="/dashboard" className="btn-primary">Open dashboard</Link> : (<><Link to="/login" className="btn-ghost">Log in</Link><Link to="/register" className="btn-primary">Create account</Link></>)}
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 text-center sm:pt-20">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <div className="chip mx-auto mb-6 border-gold-400/30 text-gold-300">₹75 Cr purse · 20-player squads · 10 franchises</div>
          <h1 className="h-display text-5xl font-bold leading-[0.95] text-white sm:text-7xl">Run the franchise.<br /><span className="bg-gradient-to-r from-gold-300 to-gold-500 bg-clip-text text-transparent">Win the auction.</span></h1>
          <p className="mx-auto mt-6 max-w-2xl text-base text-slate-400 sm:text-lg">Take charge of one IPL franchise and build a 20-player squad against nine AI auction managers – each with its own strategy, budget pressure and bidding personality.</p>
          <div className="mt-9 flex justify-center gap-3">
            <Link to={token ? '/new' : '/register'} className="btn-primary px-6 py-3 text-base">Start an auction <ArrowRight size={18} /></Link>
            {!token && <Link to="/login" className="btn-ghost px-6 py-3 text-base">I have an account</Link>}
          </div>
        </motion.div>
        {data?.teams && (
          <div className="mt-14 flex flex-wrap justify-center gap-3">
            {data.teams.map((t, i) => <motion.div key={t.code} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }}><TeamBadge team={t} size={52} /></motion.div>)}
          </div>
        )}
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-5 pb-16 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <div key={f.title} className="card card-pad">
            <f.icon className="mb-3 text-gold-400" size={22} />
            <div className="font-semibold text-white">{f.title}</div>
            <p className="mt-1.5 text-sm text-slate-400">{f.text}</p>
          </div>
        ))}
      </section>
      <footer className="mx-auto max-w-6xl px-5 pb-10 text-xs text-slate-500">
        <div className="flex items-start gap-2"><ShieldCheck size={14} className="mt-0.5 shrink-0" /><p>Fan-made simulator, not affiliated with the IPL, BCCI or any franchise. Team names are used descriptively; logos are not included. Auction rules are custom game rules. Player game ratings are editorial estimates. IPL statistics are computed from Cricsheet ball-by-ball data (cricsheet.org), used under the Open Data Commons Attribution License (ODC-BY 1.0).</p></div>
      </footer>
    </div>
  );
}
