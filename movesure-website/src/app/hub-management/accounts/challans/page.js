'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ClipboardList, Search, Download, AlertTriangle, RefreshCw, ChevronRight, Truck, Users, Inbox } from 'lucide-react';
import { useAuth } from '@/app/utils/auth';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { challanAccountsApi, transportLedgersApi } from '@/components/hub-management/accounts/api';
import HubProgressBar from '@/components/hub-management/accounts/transport-ledgers/HubProgressBar';
import { inr, formatDate, todayLocalDate } from '@/components/hub-management/accounts/helpers';
import { useChallanEntryFlows } from '@/components/hub-management/accounts/useChallanEntryFlows';

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const RANGES = [
  { id: 'today', label: 'Aaj', from: () => todayLocalDate() },
  { id: '7', label: '7 din', from: () => daysAgo(6) },
  { id: '30', label: '30 din', from: () => daysAgo(29) },
  { id: 'month', label: 'Is mahine', from: () => `${todayLocalDate().slice(0, 8)}01` },
];

// Only challans that left the booking branch AND reached the hub have a full hisab.
const isReady = (r) => r.is_dispatched && r.is_received_at_hub;
const SUM_KEYS = ['bilties', 'packages', 'weight', 'freight_total', 'freight_topay', 'freight_paid', 'freight_tbb', 'truck_bhada',
  'loading_labour', 'unloading_labour', 'other_labour', 'total_expense', 'margin', 'paid', 'baaki'];
const sumRows = (rows) => {
  const t = Object.fromEntries(SUM_KEYS.map((k) => [k, 0]));
  rows.forEach((r) => SUM_KEYS.forEach((k) => { t[k] += Number(r[k]) || 0; }));
  return { ...t, challans: rows.length };
};

export default function ChallanHisabListPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { branchId, isAllBranches } = useBranch();
  const effectiveBranchId = isAllBranches ? user?.branch_id : branchId;

  const [range, setRange] = useState('7');
  const [from, setFrom] = useState(daysAgo(6));
  const [to, setTo] = useState(todayLocalDate());
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [data, setData] = useState({ rows: [], totals: null, hidden: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hubMap, setHubMap] = useState({}); // challan_no -> { hub_counts, completion }

  useEffect(() => { const t = setTimeout(() => setQ(qInput.trim()), 300); return () => clearTimeout(t); }, [qInput]);

  const load = useCallback(async () => {
    try {
      setLoading(true); setError(null);
      const res = await challanAccountsApi.list({
        from_date: from || undefined, to_date: to || undefined,
        branch_id: isAllBranches ? undefined : branchId || undefined,
        q: q || undefined, only_missing: onlyMissing ? 'true' : undefined, limit: 300,
      });
      const all = res.data || [];
      const rows = all.filter(isReady);
      setData({ rows, totals: sumRows(rows), hidden: all.length - rows.length });
      // unloading status for the same dates (hub challan list) — optional
      transportLedgersApi.challans({ from_date: from || undefined, to_date: to || undefined, branch_id: isAllBranches ? undefined : branchId || undefined, page: 1, page_size: 300 })
        .then((h) => setHubMap(Object.fromEntries((h.data?.rows || []).map((r) => [r.challan_no, r]))))
        .catch(() => setHubMap({}));
    } catch (err) {
      setError(err.message || 'Load nahi hua');
    } finally {
      setLoading(false);
    }
  }, [from, to, q, onlyMissing, branchId, isAllBranches]);

  useEffect(() => { load(); }, [load]);

  const flows = useChallanEntryFlows({ user, branchId: effectiveBranchId, onDone: load });

  const pickRange = (r) => { setRange(r.id); setFrom(r.from()); setTo(todayLocalDate()); };
  const t = data.totals || {};
  const missingCount = useMemo(() => data.rows.filter((r) => r.missing?.length).length, [data.rows]);

  const exportCsv = () => {
    const head = ['Challan', 'Date', 'Truck', 'Driver', 'Bilties', 'Packages', 'Weight', 'Freight', 'To-pay', 'Paid freight', 'Truck bhada', 'Loading', 'Unloading', 'Other labour', 'Kharcha', 'Bacha', 'Paid', 'Baaki', 'Missing'];
    const lines = data.rows.map((r) => [r.challan_no, r.date, r.truck_number || '', r.driver_name || '', r.bilties, r.packages, r.weight, r.freight_total, r.freight_topay, r.freight_paid,
      r.truck_bhada, r.loading_labour, r.unloading_labour, r.other_labour, r.total_expense, r.margin, r.paid, r.baaki, (r.missing || []).join(' ')]);
    const csv = [head, ...lines].map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `Challan_Hisab_${from}_to_${to}.csv`;
    a.click();
  };

  const Cell = ({ r, part, value, onFill }) => {
    if (r.missing?.includes(part)) {
      return (
        <button onClick={(e) => { e.stopPropagation(); onFill(); }} title="Entry abhi nahi — click karke jodo"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold hover:bg-amber-200">
          <AlertTriangle className="w-3.5 h-3.5" /> jodo
        </button>
      );
    }
    return <span className="font-bold">{Number(value) ? inr(value) : '—'}</span>;
  };

  const fillTruck = (r) => flows.startBhada(r.challan_no, [r.truck_number, r.driver_name].filter(Boolean));
  const fillLoad = (r) => flows.startLabour(r.challan_no, 'load');
  const fillUnload = (r) => flows.startLabour(r.challan_no, 'unload');

  return (
    <div className="w-full px-4 sm:px-6 py-5 text-black space-y-4">
      {/* header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center"><ClipboardList className="w-6 h-6" /></div>
          <div>
            <h1 className="text-2xl font-extrabold">Challan Hisab</h1>
            <p className="text-sm text-gray-700">Har challan ka truck bhada, loading, unloading aur bacha ek jagah · sirf <b>dispatched + hub received</b> challan</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="p-2.5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50" title="Refresh"><RefreshCw className="w-5 h-5" /></button>
          <button onClick={exportCsv} disabled={!data.rows.length} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gray-900 text-white font-bold disabled:opacity-40">
            <Download className="w-4 h-4" /> CSV
          </button>
        </div>
      </div>

      {/* filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-3 flex items-center gap-2 flex-wrap">
        {RANGES.map((r) => (
          <button key={r.id} onClick={() => pickRange(r)}
            className={`px-3 py-2 rounded-lg text-sm font-bold border ${range === r.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-gray-300 hover:bg-gray-50'}`}>{r.label}</button>
        ))}
        <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setRange('custom'); }} className="px-2.5 py-2 border border-gray-300 rounded-lg text-sm text-black" />
        <span className="text-sm font-semibold">→</span>
        <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setRange('custom'); }} className="px-2.5 py-2 border border-gray-300 rounded-lg text-sm text-black" />
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" />
          <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Challan no (e.g. 441)"
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
        </div>
        <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-bold cursor-pointer ${onlyMissing ? 'bg-amber-100 border-amber-300 text-amber-900' : 'bg-white border-gray-300'}`}>
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} className="w-4 h-4 accent-amber-600" />
          Sirf baaki entry
        </label>
      </div>

      {/* totals */}
      {data.totals && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          {[
            { l: 'Challans', v: t.challans ?? data.rows.length, sub: `${missingCount} mein entry baaki`, money: false, cls: 'border-gray-200' },
            { l: 'Freight', v: t.freight_total, sub: `To-pay ${inr(t.freight_topay)}`, cls: 'border-indigo-200 bg-indigo-50' },
            { l: 'Truck bhada', v: t.truck_bhada, cls: 'border-blue-200 bg-blue-50' },
            { l: 'Loading', v: t.loading_labour, cls: 'border-cyan-200 bg-cyan-50' },
            { l: 'Unloading', v: t.unloading_labour, sub: t.other_labour ? `Other ${inr(t.other_labour)}` : '', cls: 'border-violet-200 bg-violet-50' },
            { l: 'Kul kharcha', v: t.total_expense, sub: `Baaki ${inr(t.baaki)}`, cls: 'border-rose-200 bg-rose-50' },
            { l: 'Bacha (margin)', v: t.margin, cls: Number(t.margin) >= 0 ? 'border-emerald-300 bg-emerald-50' : 'border-rose-300 bg-rose-50', strong: true },
          ].map((c) => (
            <div key={c.l} className={`rounded-xl border px-4 py-3 bg-white ${c.cls}`}>
              <p className="text-xs font-bold uppercase tracking-wide">{c.l}</p>
              <p className={`text-xl font-extrabold ${c.strong ? (Number(c.v) >= 0 ? 'text-emerald-700' : 'text-rose-700') : ''}`}>{c.money === false ? c.v : `₹${inr(c.v)}`}</p>
              {c.sub && <p className="text-xs text-gray-700">{c.sub}</p>}
            </div>
          ))}
        </div>
      )}

      {data.hidden > 0 && !loading && (
        <p className="text-xs font-semibold text-gray-700">{data.hidden} challan chhupe hain (abhi dispatch / hub receive nahi hue).</p>
      )}
      {error && <div className="bg-red-50 border border-red-200 text-red-800 font-semibold rounded-xl px-4 py-3">{error}</div>}

      {/* table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center"><Loader2 className="w-7 h-7 mx-auto animate-spin text-indigo-600" /></div>
        ) : data.rows.length === 0 ? (
          <div className="py-16 text-center">
            <Inbox className="w-10 h-10 mx-auto text-gray-400 mb-2" />
            <p className="font-bold">Koi challan nahi mila</p>
            <p className="text-sm text-gray-700">dates ya search badal ke dekho</p>
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead className="bg-gray-100 text-xs uppercase tracking-wide sticky top-0">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">Challan</th>
                    <th className="text-left px-4 py-3 font-bold">Truck / Driver</th>
                    <th className="text-right px-4 py-3 font-bold">Freight</th>
                    <th className="text-right px-4 py-3 font-bold">Truck</th>
                    <th className="text-right px-4 py-3 font-bold">Loading</th>
                    <th className="text-right px-4 py-3 font-bold">Unloading</th>
                    <th className="text-right px-4 py-3 font-bold">Kharcha</th>
                    <th className="text-right px-4 py-3 font-bold">Bacha</th>
                    <th className="text-left px-4 py-3 font-bold w-40">Unloading</th>
                    <th className="px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.rows.map((r) => (
                    <tr key={r.challan_id || r.challan_no} onClick={() => router.push(`/hub-management/accounts/challans/${encodeURIComponent(r.challan_no)}`)}
                      className={`cursor-pointer hover:bg-indigo-50/50 ${r.missing?.length ? 'bg-amber-50/30' : ''}`}>
                      <td className="px-4 py-3">
                        <p className="text-lg font-extrabold">{r.challan_no}</p>
                        <p className="text-xs">{formatDate(r.date)}{r.is_dispatched === false ? ' · not dispatched' : ''}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold">{r.truck_number || '—'}</p>
                        <p className="text-xs">{r.driver_name || ''}</p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-bold">{inr(r.freight_total)}</p>
                        <p className="text-xs">{r.bilties} bilty · {inr(r.weight)} kg</p>
                      </td>
                      <td className="px-4 py-3 text-right"><Cell r={r} part="truck" value={r.truck_bhada} onFill={() => fillTruck(r)} /></td>
                      <td className="px-4 py-3 text-right"><Cell r={r} part="loading" value={r.loading_labour} onFill={() => fillLoad(r)} /></td>
                      <td className="px-4 py-3 text-right"><Cell r={r} part="unloading" value={r.unloading_labour} onFill={() => fillUnload(r)} /></td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-bold">{inr(r.total_expense)}</p>
                        {Number(r.baaki) > 0 && <p className="text-xs text-rose-700 font-semibold">baaki {inr(r.baaki)}</p>}
                      </td>
                      <td className={`px-4 py-3 text-right text-lg font-extrabold ${Number(r.margin) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{inr(r.margin)}</td>
                      <td className="px-4 py-3">
                        {hubMap[r.challan_no]?.hub_counts ? (() => {
                          const hrow = hubMap[r.challan_no]; const hc = hrow.hub_counts; const comp = hrow.completion || {};
                          return (
                            <div>
                              <HubProgressBar counts={hc} height="h-2" />
                              <p className={`text-[11px] font-extrabold mt-1 ${comp.is_completed ? 'text-emerald-700' : hc.pending ? 'text-rose-700' : 'text-amber-800'}`}>
                                {comp.is_completed ? '✓ Clear' : hc.pending ? `${hc.pending} pending` : 'Complete baaki'}
                                {(hc.in_godown || hc.short || hc.not_received) ? ` · ${(hc.in_godown || 0) + (hc.short || 0) + (hc.not_received || 0)} open` : ''}
                              </p>
                            </div>
                          );
                        })() : <span className="text-xs text-gray-500">hub par nahi</span>}
                      </td>
                      <td className="px-2"><ChevronRight className="w-5 h-5 text-gray-400" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* phone / tablet cards */}
            <div className="lg:hidden divide-y divide-gray-100">
              {data.rows.map((r) => (
                <div key={`m-${r.challan_id || r.challan_no}`} onClick={() => router.push(`/hub-management/accounts/challans/${encodeURIComponent(r.challan_no)}`)} className="p-4 cursor-pointer">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-lg font-extrabold">Challan {r.challan_no} <span className="text-xs font-semibold">· {formatDate(r.date)}</span></p>
                      <p className="text-xs">{[r.truck_number, r.driver_name].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                    <p className={`text-lg font-extrabold ${Number(r.margin) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>₹{inr(r.margin)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {[['truck', 'Truck', r.truck_bhada, () => fillTruck(r), Truck], ['loading', 'Loading', r.loading_labour, () => fillLoad(r), Users], ['unloading', 'Unloading', r.unloading_labour, () => fillUnload(r), Users]].map(([part, l, v, fill, I]) => (
                      r.missing?.includes(part) ? (
                        <button key={part} onClick={(e) => { e.stopPropagation(); fill(); }} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold">
                          <AlertTriangle className="w-3 h-3" /> {l} jodo
                        </button>
                      ) : (
                        <span key={part} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 border border-gray-200 text-xs font-bold"><I className="w-3 h-3" /> {l} ₹{inr(v)}</span>
                      )
                    ))}
                  </div>
                  <p className="text-xs mt-2">Freight <b>₹{inr(r.freight_total)}</b> · Kharcha <b>₹{inr(r.total_expense)}</b></p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {flows.modals}
    </div>
  );
}
