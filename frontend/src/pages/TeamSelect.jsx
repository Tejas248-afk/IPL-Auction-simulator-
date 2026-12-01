import { useNavigate, useSearchParams } from 'react-router-dom';
import { teamAccent } from '../utils/format.js';
import { motion } from 'framer-motion';
import { useApi } from '../hooks/useApi.js';
import { PageHeader, Loading, ErrorState } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';

export default function TeamSelect() {
  const { data, error, loading, reload } = useApi('/teams');
  const nav = useNavigate();
  const [params] = useSearchParams();
  const room = params.get('mode') === 'room';
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div>
      <PageHeader eyebrow={room ? 'Create multiplayer room · step 1 of 2' : 'Step 1 of 2'} title="Choose your franchise" subtitle={room ? 'Pick your team – you will get a room code to share. Friends join with the code and pick the other franchises; AI managers run the rest.' : 'You will own this team for the whole auction. The other nine franchises are run by AI managers with their own strategies.'} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.teams.map((t, i) => (
          <motion.button key={t.code} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} onClick={() => nav(`/new/${t.code}${room ? '?mode=room' : ''}`)}
            className="card group relative overflow-hidden p-5 text-left transition hover:-translate-y-0.5 hover:border-white/20">
            <div className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${t.primaryColor}, ${t.secondaryColor})` }} />
            <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-20 blur-2xl transition group-hover:opacity-40" style={{ background: t.primaryColor }} />
            <div className="flex items-center gap-4">
              <TeamBadge team={t} size={56} />
              <div><div className="font-semibold text-white">{t.name}</div><div className="text-xs text-slate-400">{t.homeGround}</div></div>
            </div>
            <p className="mt-4 text-sm text-slate-400">{t.description}</p>
            <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs">
              <span className="text-slate-500">If AI-controlled:</span>
              <span className="font-semibold" style={{ color: teamAccent(t) }}>{t.personality?.label}</span>
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
