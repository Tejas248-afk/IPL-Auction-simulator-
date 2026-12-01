import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useApi } from '../hooks/useApi.js';
import { Card, PageHeader, Loading, ErrorState, Tabs, Modal } from '../components/ui.jsx';
import { formatCr, fmtDate, ROLE_SHORT, teamAccent } from '../utils/format.js';
import { api } from '../services/api.js';

const TYPE_CLS = { SOLD: 'text-emerald-300', UNSOLD: 'text-slate-400', SYSTEM: 'text-gold-300' };

export default function AuctionLog() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/auctions/${id}/history`);
  const [tab, setTab] = useState('lots'); const [filter, setFilter] = useState('ALL');
  const [bids, setBids] = useState(null);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const lots = data.lots.filter((l) => filter === 'ALL' || l.status === filter);
  const showBids = async (l) => { const r = await api.get(`/auctions/${id}/bids/${l.player.id}`); setBids({ name: l.player.fullName, list: r.data.bids }); };
  return (
    <div>
      <PageHeader eyebrow={data.auction.name} title="Auction log" subtitle={`${data.bidCount} bids recorded · ${data.lots.filter((l) => l.status === 'SOLD').length} players sold`} actions={<button className="btn-ghost" onClick={reload}>Refresh</button>} />
      <div className="mb-4 flex flex-wrap gap-3"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'lots', label: 'Lots' }, { value: 'events', label: 'Event log' }]} />
        {tab === 'lots' && <Tabs value={filter} onChange={setFilter} tabs={[{ value: 'ALL', label: 'All' }, { value: 'SOLD', label: 'Sold' }, { value: 'UNSOLD', label: 'Unsold' }, { value: 'PENDING', label: 'Pending' }]} />}</div>
      {tab === 'lots' ? (
        <Card className="overflow-x-auto"><table className="table-base"><thead><tr><th>Lot</th><th>Player</th><th>Role</th><th className="text-right">Base</th><th>Status</th><th>Team</th><th className="text-right">Price</th><th /></tr></thead>
          <tbody>{lots.map((l) => (
            <tr key={l.id}><td className="text-slate-500">{l.lotNumber}{l.round > 1 && <span className="ml-1 text-[10px] text-amber-300">R{l.round}</span>}</td><td className="font-medium">{l.player.fullName}</td><td className="text-slate-400">{ROLE_SHORT[l.player.role]}</td><td className="text-right tabular-nums text-slate-400">{formatCr(l.player.basePrice)}</td>
              <td className={TYPE_CLS[l.status] || 'text-slate-500'}>{l.status === 'SOLD' && l.soldVia === 'SUPPLEMENTARY' ? 'SOLD (supp.)' : l.status}</td>
              <td>{l.soldTo ? <span style={{ color: teamAccent(l.soldTo) }} className="font-semibold">{l.soldTo.shortName}</span> : '—'}</td>
              <td className="text-right font-semibold tabular-nums">{l.soldPrice ? formatCr(l.soldPrice) : '—'}</td>
              <td>{l.status !== 'PENDING' && <button className="text-xs text-gold-300 hover:underline" onClick={() => showBids(l)}>Bids</button>}</td></tr>))}</tbody></table></Card>
      ) : (
        <Card className="p-4"><div className="space-y-1.5">{data.logs.map((l) => <div key={l.id} className="flex gap-3 text-sm"><span className="w-36 shrink-0 text-xs text-slate-500">{fmtDate(l.createdAt)}</span><span className={`w-16 shrink-0 text-xs font-semibold ${TYPE_CLS[l.type] || 'text-slate-400'}`}>{l.type}</span><span className="text-slate-300">{l.message}</span></div>)}</div></Card>
      )}
      <Modal open={!!bids} onClose={() => setBids(null)} title={`Bid history – ${bids?.name}`}>
        {bids?.list.length ? bids.list.map((b, i) => <div key={i} className="flex justify-between border-b border-white/[0.04] py-1.5 text-sm"><span>{b.team} {b.isAi ? <span className="text-xs text-slate-500">AI</span> : <span className="text-xs text-gold-300">You</span>}</span><span className="font-semibold">{formatCr(b.amount)}</span></div>) : <div className="text-sm text-slate-400">No bids – the player was not bid on.</div>}
      </Modal>
    </div>
  );
}
