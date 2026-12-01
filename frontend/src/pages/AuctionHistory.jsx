import { useApi } from '../hooks/useApi.js';
import { PageHeader, Loading, ErrorState, EmptyState } from '../components/ui.jsx';
import { AuctionRow } from './Dashboard.jsx';
import { api, errMsg } from '../services/api.js';
import { Link } from 'react-router-dom';

export default function AuctionHistory() {
  const { data, error, loading, reload } = useApi('/auctions');
  const del = async (a) => { if (!window.confirm(`Delete "${a.name}"?`)) return; try { await api.delete(`/auctions/${a.id}`); reload(); } catch (e) { alert(errMsg(e)); } };
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div>
      <PageHeader eyebrow="History" title="Auction history" subtitle="Every auction session you have created. Open one to see its squads, log and results." />
      <div className="space-y-3">{data.auctions.length ? data.auctions.map((a) => <AuctionRow key={a.id} a={a} onDelete={del} />) : <EmptyState title="No auctions yet" action={<Link to="/new" className="btn-primary">Start one</Link>} />}</div>
    </div>
  );
}
