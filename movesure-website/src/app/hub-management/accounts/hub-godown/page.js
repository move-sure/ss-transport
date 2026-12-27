'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Loader2, Warehouse, Search, RefreshCw, Check, Truck, PackageCheck, History, Inbox, X } from 'lucide-react';
import { useAuth } from '@/app/utils/auth';
import { hubApi } from '@/components/hub-management/accounts/api';
import { formatINR, formatDate } from '@/components/hub-management/accounts/helpers';
import { customAlert } from '@/components/common/alert-system';
import { HUB_STATUS, isLocalBilty } from '@/components/hub-management/accounts/transport-ledgers/shared';
import TransportPicker from '@/components/hub-management/accounts/transport-ledgers/TransportPicker';
import { HistoryModal } from '@/components/hub-management/accounts/transport-ledgers/HubStatusCell';

const TABS = [
  ['', 'Sab'],
  ['in_godown', 'Godown mein'],
  ['short', 'Short'],
  ['not_received', 'Nahi aaya'],
];

// Every bilty still needing action after unloading: in our godown, short, or never arrived.
export default function HubGodownPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState({});
  const [pickFor, setPickFor] = useState(null);   // row
  const [historyGr, setHistoryGr] = useState(null);

  useEffect(() => { const t = setTimeout(() => setQ(qInput.trim()), 300); return () => clearTimeout(t); }, [qInput]);

  const load = useCallback(async () => {
    try {
      setLoading(true); setError(null);
      const res = await hubApi.godown({ status: tab || undefined, q: q || undefined, from_date: from || undefined, to_date: to || undefined });
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Load nahi hua');
    } finally {
      setLoading(false);
    }
  }, [tab, q, from, to]);

  useEffect(() => { load(); }, [load]);

  const save = async (row, item, okText) => {
    setBusy((b) => ({ ...b, [row.gr_no]: true }));
    try {
      const res = await hubApi.setStatus({ challan_no: row.challan_no, items: [{ gr_no: row.gr_no, ...item }], post_to_ledger: true, updated_by: user?.id });
      const r = (res.results || [])[0] || {};
      if (r.status === 'error') customAlert(r.message || 'Save nahi hua', 'error');
      else {
        customAlert(r.ledger_pending ? `${okText} — ledger pending: ${r.ledger_pending} (Hub challan par Add kaat karo)` : okText, r.ledger_pending ? 'warning' : 'success');
        load();
      }
    } catch (err) {
      customAlert(err.message || 'Save nahi hua', 'error');
    } finally {
      setBusy((b) => { const n = { ...b }; delete n[row.gr_no]; return n; });
    }
  };

  const rows = data?.rows || [];
  const counts = data?.counts || {};
  const totalCount = (Number(counts.in_godown) || 0) + (Number(counts.short) || 0) + (Number(counts.not_received) || 0);

  return (
    <div className="px-4 sm:px-6 py-5 w-full text-black space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center"><Warehouse className="w-6 h-6" /></div>
          <div>
            <h1 className="text-2xl font-extrabold">Godown</h1>
            <p className="text-sm text-gray-700">Jo bilty abhi aage nahi gayi — godown mein, short, ya nahi aayi. Har din yahan se aage bhejo.</p>
          </div>
        </div>
        <button onClick={load} className="p-2.5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50" title="Refresh"><RefreshCw className="w-5 h-5" /></button>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 p-3 flex flex-wrap items-center gap-2">
        {TABS.map(([k, l]) => {
          const n = k ? counts[k] : totalCount;
          const active = tab === k;
          return (
            <button key={k || 'all'} onClick={() => setTab(k)}
              className={`px-3 py-2 rounded-xl text-sm font-extrabold border ${active ? (k ? HUB_STATUS[k].badge : 'bg-gray-900 text-white border-gray-900') : 'bg-white border-gray-300 hover:bg-gray-50'}`}>
              {l} <span className={active ? 'opacity-80' : 'text-gray-500'}>{n ?? 0}</span>
            </button>
          );
        })}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" />
          <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="GR, challan, party…"
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
        </div>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-2 border border-gray-300 rounded-lg text-sm text-black" />
        <span className="text-sm">→</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-2 border border-gray-300 rounded-lg text-sm text-black" />
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-800 font-semibold rounded-xl px-4 py-3">{error}</div>}

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-14 text-center"><Loader2 className="w-7 h-7 mx-auto animate-spin text-blue-600" /></div>
        ) : rows.length === 0 ? (
          <div className="py-14 text-center">
            <Inbox className="w-10 h-10 mx-auto text-gray-400 mb-2" />
            <p className="font-bold">✓ Godown khali — sab bilty aage chali gayi</p>
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-100 text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold">GR</th>
                    <th className="text-left px-4 py-3 font-bold">Challan</th>
                    <th className="text-left px-4 py-3 font-bold">Station</th>
                    <th className="text-left px-4 py-3 font-bold">Consignee</th>
                    <th className="text-right px-4 py-3 font-bold">Pkg</th>
                    <th className="text-right px-4 py-3 font-bold">Amount</th>
                    <th className="text-center px-4 py-3 font-bold">Days</th>
                    <th className="text-left px-4 py-3 font-bold">Status / Remark</th>
                    <th className="text-right px-4 py-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r) => <GodownRow key={`${r.challan_no}-${r.gr_no}`} r={r} busy={busy[r.gr_no]} onPick={() => setPickFor(r)} save={save} onHistory={() => setHistoryGr(r.gr_no)} />)}
                </tbody>
              </table>
            </div>
            <div className="lg:hidden divide-y divide-gray-100">
              {rows.map((r) => <GodownCard key={`m-${r.challan_no}-${r.gr_no}`} r={r} busy={busy[r.gr_no]} onPick={() => setPickFor(r)} save={save} />)}
            </div>
          </>
        )}
      </div>

      {pickFor && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 sm:p-4" onClick={() => setPickFor(null)}>
          <div className="bg-white text-black rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-base font-extrabold">GR {pickFor.gr_no} → kis transport ko?</h4>
              <button onClick={() => setPickFor(null)} className="p-1 rounded-full hover:bg-gray-100"><X className="w-5 h-5" /></button>
            </div>
            <TransportPicker label={null} value={null} stationCityId={pickFor.station_city_id} placeholder="Transport chuno"
              onChange={(o) => { const r = pickFor; setPickFor(null); save(r, { status: 'crossing_done', transport_id: o.transport_id || o.id }, `GR ${r.gr_no} crossing done`); }} />
            <p className="text-xs mt-2">Station: <b>{pickFor.station || '-'}</b>. Ye bilty us transport ke ledger mein post ho jayegi.</p>
          </div>
        </div>
      )}
      {historyGr && <HistoryModal gr={historyGr} onClose={() => setHistoryGr(null)} />}
    </div>
  );
}

function Badge({ r }) {
  const meta = HUB_STATUS[r.status] || HUB_STATUS.pending;
  const text = r.status === 'short' ? `Short ${r.received_packages ?? '?'}/${r.packages ?? '?'}` : (r.label || meta.label);
  return <span className={`inline-block px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${meta.badge}`}>{text}</span>;
}

function Actions({ r, busy, onPick, save }) {
  if (busy) return <Loader2 className="w-5 h-5 animate-spin inline" />;
  const b = 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap';
  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {isLocalBilty(r) ? (
        <span className={`${b} bg-blue-50 border border-blue-200 text-blue-800`}>🏠 Kanpur — local</span>
      ) : (
        <button onClick={onPick} className={`${b} bg-emerald-600 hover:bg-emerald-700 text-white`}><Check className="w-3.5 h-3.5" /> Crossing done ▸</button>
      )}
      <button onClick={() => save(r, { status: 'delivered_from_godown' }, `GR ${r.gr_no} godown se delivery`)} className={`${b} border border-gray-300 hover:bg-gray-50`}>
        <Truck className="w-3.5 h-3.5" /> Godown se delivery
      </button>
      {(r.status === 'not_received' || r.status === 'short') && (
        <button onClick={() => save(r, { status: 'in_godown' }, `GR ${r.gr_no} aa gaya — godown mein`)} className={`${b} border border-blue-300 text-blue-800 hover:bg-blue-50`}>
          <PackageCheck className="w-3.5 h-3.5" /> Aa gaya
        </button>
      )}
    </div>
  );
}

function GodownRow({ r, busy, onPick, save, onHistory }) {
  const late = Number(r.days) > 3;
  return (
    <tr className="hover:bg-gray-50 align-top">
      <td className="px-4 py-3">
        <p className="font-extrabold">{r.gr_no}</p>
        <p className={`text-[10px] font-semibold uppercase ${r.payment_mode === 'paid' ? 'text-blue-700' : 'text-emerald-700'}`}>{r.payment_mode}</p>
      </td>
      <td className="px-4 py-3">
        <Link href={`/hub-management/accounts/transport-challans/${encodeURIComponent(r.challan_no)}`} className="font-bold text-indigo-700 hover:underline">{r.challan_no}</Link>
      </td>
      <td className="px-4 py-3 font-bold">{r.station || '-'}</td>
      <td className="px-4 py-3 max-w-[200px]">
        <p className="font-semibold truncate" title={r.consignee}>{r.consignee || '-'}</p>
        <p className="text-[11px] text-gray-600 truncate">{r.consignor}</p>
      </td>
      <td className="px-4 py-3 text-right font-bold">{r.status === 'short' ? `${r.received_packages ?? '?'}/${r.packages}` : r.packages}<p className="text-[10px] font-normal">{r.weight ? `${r.weight} kg` : ''}</p></td>
      <td className="px-4 py-3 text-right font-bold">{formatINR(r.total)}</td>
      <td className="px-4 py-3 text-center">
        <span className={`inline-block min-w-[2.5rem] px-2 py-1 rounded-lg text-sm font-extrabold ${late ? 'bg-rose-600 text-white' : 'bg-gray-100'}`}>{r.days ?? 0}</span>
        <p className="text-[10px] mt-0.5">{formatDate(r.since)}</p>
      </td>
      <td className="px-4 py-3">
        <Badge r={r} />
        {r.remark && <p className="text-[11px] italic mt-0.5 max-w-[220px]">&quot;{r.remark}&quot;</p>}
        <button onClick={onHistory} className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-blue-800 hover:underline"><History className="w-3 h-3" /> History</button>
      </td>
      <td className="px-4 py-3 text-right"><Actions r={r} busy={busy} onPick={onPick} save={save} /></td>
    </tr>
  );
}

function GodownCard({ r, busy, onPick, save }) {
  const late = Number(r.days) > 3;
  return (
    <div className="p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-extrabold">{r.gr_no} <span className="text-xs font-semibold">· Challan {r.challan_no}</span></p>
          <p className="text-xs">{r.station} · {r.consignee}</p>
        </div>
        <span className={`px-2 py-1 rounded-lg text-sm font-extrabold ${late ? 'bg-rose-600 text-white' : 'bg-gray-100'}`}>{r.days ?? 0}d</span>
      </div>
      <div className="flex items-center gap-2 flex-wrap"><Badge r={r} /><span className="text-xs font-bold">₹{formatINR(r.total)} · {r.packages} pkg</span></div>
      {r.remark && <p className="text-xs italic">&quot;{r.remark}&quot;</p>}
      <Actions r={r} busy={busy} onPick={onPick} save={save} />
    </div>
  );
}
