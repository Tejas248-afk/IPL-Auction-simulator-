import { Link, useParams } from 'react-router-dom';
import { useApi } from '../hooks/useApi.js';
import { PageHeader, Loading, ErrorState } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import SquadView from '../components/SquadView.jsx';

export default function MySquad() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/auctions/${id}/squads`);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const mine = data.teams.find((t) => t.isMine);
  if (!mine) return <ErrorState message="You don't control a franchise in this auction." />;
  return (
    <div>
      <PageHeader eyebrow={data.auction.name} title="My squad" subtitle={mine.team.name}
        actions={<><button className="btn-ghost" onClick={reload}>Refresh</button>{data.auction.status !== 'COMPLETED' && <Link to={`/auction/${id}`} className="btn-primary">Back to auction</Link>}</>} />
      <div className="mb-5 flex items-center gap-3"><TeamBadge team={mine.team} size={44} /><div className="text-sm text-slate-400">Your franchise</div></div>
      <SquadView entry={mine} squadSize={data.auction.squadSize} startingPurse={data.auction.startingPurse} />
    </div>
  );
}
