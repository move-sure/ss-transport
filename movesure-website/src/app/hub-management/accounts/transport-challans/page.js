'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, AlertCircle, ClipboardCheck, ChevronRight, RefreshCw, Warehouse, Inbox } from 'lucide-react';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { transportLedgersApi } from '@/components/hub-management/accounts/api';
import { formatDate, todayLocalDate } from '@/components/hub-management/accounts/helpers';
import { daysAgo } from '@/components/hub-management/accounts/transport-ledgers/shared';
import HubProgressBar from '@/components/hub-management/accounts/transport-ledgers/HubProgressBar';

const PAGE_SIZE = 50;
const CHIPS = [
  ['pending', 'Pending unloading'],
  ['ready', 'Ready to complete'],
  ['completed', 'Completed'],
  ['all', 'All'],
];

const stateOf = (r) => r.completion?.state || (r.completion?.is_completed ? 'completed' : (Number(r.hub_counts?.pending) ? 'in_progress' : 'ready'));

// Challans received at the hub: unloading progress (crossing / godown / short / nahi aaya) and completion.
export default function HubChallansPage() {
  const router = useRouter();
  const { branchId, isAllBranches } = useBranch();
  const [fromDate, setFromDate] = useState(daysAgo(30));
  const [toDate, setToDate] = useState(todayLocalDate());
  const [chip, setChip] = useState('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await transportLedgersApi.challans({
        from_date: fromDate || undefined, to_date: toDate || undefined,
        branch_id: isAllBranches ? undefined : branchId, page, page_size: PAGE_SIZE,
      });
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load challans');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, branchId, isAllBranches, page]);

  useEffect(() => { load(); }, [load]);

  const all = useMemo(() => data?.rows || [], [data]);
  const chipCount = useMemo(() => {
    const c = { pending: 0, ready: 0, completed: 0, all: all.length };
    all.forEach((r) => {
      const s = stateOf(r);
      if (s === 'completed') c.completed += 1;
      else { c.pending += 1; if (s === 'ready') c.ready += 1; }
    });
    return c;
  }, [all]);
  const rows = all.filter((r) => {
    const s = stateOf(r);
    if (chip === 'pending') return s !== 'completed';
    if (chip === 'ready') return s === 'ready';
    if (chip === 'completed') return s === 'completed';
    return true;
  });
  const sum = all.reduce((a, r) => {
    const h = r.hub_counts || {};
    return { pending: a.pending + (Number(h.pending) || 0), godown: a.godown + (Number(h.in_godown) || 0), short: a.short + (Number(h.short) || 0), nr: a.nr + (Number(h.not_received) || 0) };
  }, { pending: 0, godown: 0, short: 0, nr: 0 });
  const pages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));

  return (
    <div className="px-4 sm:px-6 py-5 w-full text-black space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-2.5 rounded-xl shadow-md"><ClipboardCheck className="w-6 h-6 text-white" /></div>
          <div>
            <h1 className="text-2xl font-extrabold">Hub Challans</h1>
            <p className="text-sm text-gray-700">Truck unload hua → har bilty mark karo (Crossing / Godown / Short / Nahi aaya) → Complete</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => router.push('/hub-management/accounts/hub-godown')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">
            <Warehouse className="w-4 h-4" /> Godown list
          </button>
          <button onClick={load} className="p-2.5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50" title="Refresh"><RefreshCw className="w-5 h-5" /></button>
        </div>
      </div>

      {/* counters */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          ['Challans', all.length, 'border-gray-200'],
          ['Pending bilties', sum.pending, sum.pending ? 'border-amber-300 bg-amber-50' : 'border-gray-200'],
          ['Godown mein', sum.godown, 'border-blue-200 bg-blue-50'],
          ['Short', sum.short, 'border-amber-200 bg-amber-50'],
          ['Nahi aaya', sum.nr, 'border-rose-200 bg-rose-50'],
        ].map(([l, v, cls]) => (
          <div key={l} className={`rounded-xl border bg-white px-4 py-3 ${cls}`}>
            <p className="text-xs font-bold uppercase tracking-wide">{l}</p>
            <p className="text-2xl font-extrabold">{v}</p>
          </div>
        ))}
      </div>

      {/* filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-3 flex flex-wrap items-center gap-2">
        {CHIPS.map(([k, l]) => (
          <button key={k} onClick={() => setChip(k)}
            className={`px-3 py-2 rounded-xl text-sm font-extrabold border ${chip === k ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-300 hover:bg-gray-50'}`}>
            {l} <span className={chip === k ? 'opacity-80' : 'text-gray-500'}>{chipCount[k]}</span>
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
          <span className="text-sm font-semibold">→</span>
          <input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 font-semibold rounded-xl px-4 py-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" /> {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-14 text-center"><Loader2 className="w-7 h-7 mx-auto text-emerald-600 animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="py-14 text-center">
            <Inbox className="w-10 h-10 mx-auto text-gray-400 mb-2" />
            <p className="font-bold">{chip === 'pending' ? '✓ Koi challan pending nahi' : 'Is filter mein koi challan nahi'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 text-xs uppercase tracking-wide">
                <tr>
                  <th className="text-left px-4 py-3 font-bold">Challan</th>
                  <th className="text-left px-4 py-3 font-bold">From branch</th>
                  <th className="text-left px-4 py-3 font-bold">Received at hub</th>
                  <th className="text-left px-4 py-3 font-bold w-80">Unloading</th>
                  <th className="text-left px-4 py-3 font-bold">Status</th>
                  <th className="px-3 py-3 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => {
                  const h = r.hub_counts || { total: r.bilty_count, pending: r.bilty_count };
                  const s = stateOf(r);
                  return (
                    <tr key={r.challan_no} onClick={() => router.push(`/hub-management/accounts/transport-challans/${encodeURIComponent(r.challan_no)}`)}
                      className="hover:bg-gray-50 cursor-pointer">
                      <td className="px-4 py-3">
                        <p className="text-lg font-extrabold">{r.challan_no}</p>
                        <p className="text-xs">{formatDate(r.date)} · {r.bilty_count} bilties</p>
                      </td>
                      <td className="px-4 py-3 font-semibold">{r.branch_name || '-'}</td>
                      <td className="px-4 py-3 text-xs">{r.received_at_hub_timing ? new Date(r.received_at_hub_timing).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1"><HubProgressBar counts={h} /></div>
                          <span className="text-xs font-extrabold w-16 text-right">{h.done ?? 0}/{h.total ?? r.bilty_count} done</span>
                        </div>
                        <p className="text-[11px] mt-1">
                          {[h.crossing_done && `${h.crossing_done} crossing`, h.in_godown && `${h.in_godown} godown`, h.short && `${h.short} short`, h.not_received && `${h.not_received} nahi aaya`, h.pending && `${h.pending} pending`].filter(Boolean).join(' · ')}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {s === 'completed' ? <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-extrabold">✓ Completed</span>
                          : s === 'ready' ? <span className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold">Ready to complete</span>
                            : <span className="px-3 py-1 rounded-full bg-gray-100 border border-gray-300 text-xs font-extrabold">In progress</span>}
                      </td>
                      <td className="px-3 py-3"><ChevronRight className="w-5 h-5 text-gray-400" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span>{data?.total} challans</span>
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Prev</button>
          <span>Page {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
