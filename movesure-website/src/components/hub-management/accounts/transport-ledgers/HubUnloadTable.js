'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Search, Check, Warehouse, XCircle, Eraser, Calculator, AlertTriangle, Loader2, Zap, X,
  ChevronDown, ChevronRight, CheckCircle2, Clock,
} from 'lucide-react';
import { hubApi, transportLedgersApi } from '../api';
import { formatINR } from '../helpers';
import { customAlert } from '@/components/common/alert-system';
import TransportPicker from './TransportPicker';
import AddKaatModal from './AddKaatModal';
import HubStatusCell from './HubStatusCell';
import { SOURCE_TAG, HUB_STATUS, hubKey, proofBadges, loadCityCodes, challanOrder, pfOf, isLocalBilty } from './shared';

const DONE_FILTERS = [
  ['all', 'Sab'],
  ['crossing_done', 'Crossing'],
  ['in_godown', 'Godown'],
  ['short', 'Short'],
  ['not_received', 'Nahi aaya'],
  ['delivered_from_godown', 'Delivered'],
];

// row colour by status: crossed = green, problems (godown / short / nahi aaya) = red, delivered = grey
const ROW_TONE = {
  crossing_done: 'bg-emerald-50 border-l-4 border-l-emerald-500',
  in_godown: 'bg-rose-50 border-l-4 border-l-rose-500',
  short: 'bg-rose-50 border-l-4 border-l-rose-500',
  not_received: 'bg-rose-50 border-l-4 border-l-rose-500',
  delivered_from_godown: 'bg-gray-50 border-l-4 border-l-gray-400',
  pending: 'bg-white border-l-4 border-l-transparent',
};

/**
 * Hub unloading for one challan.
 * Top: bilties already marked (green = crossing done, red = godown / short / nahi aaya).
 * Bottom: Pending / available bilties with quick buttons.
 * Crossing done posts the bilty into that transport's ledger. Changing a posted bilty to
 * Godown / Short / Nahi aaya (or another transport) offers to unassign it from the ledger first.
 */
export default function HubUnloadTable({ challanNo, rows = [], loading, userId, onChanged, highlight = [] }) {
  const [doneFilter, setDoneFilter] = useState('all');
  const [doneOpen, setDoneOpen] = useState(true);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState({});
  const [busy, setBusy] = useState({});
  const [msgs, setMsgs] = useState({});
  const [kaatRows, setKaatRows] = useState(null);
  const [confirmAll, setConfirmAll] = useState(null);
  const [ledgerAsk, setLedgerAsk] = useState(null);   // { items, posted: rows }
  const [cityCodes, setCityCodes] = useState({});
  useEffect(() => { loadCityCodes().then(setCityCodes).catch(() => {}); }, []);
  useEffect(() => { if (highlight.length) setQ(''); }, [highlight]);

  const ordered = useMemo(() => [...rows].sort(challanOrder(cityCodes)), [rows, cityCodes]);
  const byGr = useMemo(() => Object.fromEntries(ordered.map((r) => [r.gr_no, r])), [ordered]);

  const needle = q.trim().toUpperCase();
  const match = (r) => !needle || [r.gr_no, r.station, r.consignor, r.consignee, r.suggested?.transport_name, r.hub?.transport_name, r.assigned?.ledger_name]
    .some((v) => String(v || '').toUpperCase().includes(needle));

  const pendingAll = ordered.filter((r) => hubKey(r) === 'pending');
  const doneAll = ordered.filter((r) => hubKey(r) !== 'pending');
  const doneCounts = useMemo(() => {
    const c = { all: doneAll.length };
    doneAll.forEach((r) => { const k = hubKey(r); c[k] = (c[k] || 0) + 1; });
    return c;
  }, [doneAll]);
  const pendingRows = pendingAll.filter(match);
  // crossed first, then problems, then delivered
  const RANK = { not_received: 0, short: 1, in_godown: 2, crossing_done: 3, delivered_from_godown: 4 };
  const doneRows = doneAll.filter((r) => match(r) && (doneFilter === 'all' || hubKey(r) === doneFilter))
    .sort((a, b) => (RANK[hubKey(a)] - RANK[hubKey(b)]));

  const picked = ordered.filter((r) => selected[r.gr_no]);
  const isLocal = (r) => isLocalBilty(r, cityCodes);

  // ── saving ──
  const post = async (items, okText) => {
    setBusy((b) => ({ ...b, ...Object.fromEntries(items.map((i) => [i.gr_no, true])) }));
    try {
      const res = await hubApi.setStatus({ challan_no: challanNo, items, post_to_ledger: true, updated_by: userId });
      const next = {};
      (res.results || []).forEach((r) => {
        next[r.gr_no] = r.status === 'error' ? { error: r.message } : { ledger_pending: r.ledger_pending, warning: r.warning };
      });
      setMsgs((m) => ({ ...m, ...next }));
      const failed = (res.results || []).filter((r) => r.status === 'error').length;
      customAlert(okText && !failed ? okText : (res.message || 'Saved'), failed ? 'warning' : 'success');
      setSelected({});
      await onChanged?.();
    } catch (err) {
      const results = err.json?.results;
      if (results) setMsgs((m) => ({ ...m, ...Object.fromEntries(results.map((r) => [r.gr_no, { error: r.message }])) }));
      customAlert(err.message || 'Save nahi hua', 'error');
    } finally {
      setBusy((b) => { const n = { ...b }; items.forEach((i) => delete n[i.gr_no]); return n; });
    }
  };

  /** Ask before moving a ledger-posted bilty away from its transport. */
  const save = (items, okText) => {
    if (!items.length) return;
    const posted = items.map((i) => byGr[i.gr_no]).filter((r, idx) => {
      if (!r?.assigned) return false;
      const it = items[idx];
      if (it.status !== 'crossing_done') return true;                       // godown / short / nahi aaya / clear / delivered
      return it.transport_id && it.transport_id !== r.hub?.transport_id;    // different transport
    });
    if (posted.length) { setLedgerAsk({ items, posted, okText }); return; }
    post(items, okText);
  };

  const runLedgerAsk = async (unassign) => {
    const { items, posted, okText } = ledgerAsk;
    setLedgerAsk(null);
    if (unassign) {
      setBusy((b) => ({ ...b, ...Object.fromEntries(posted.map((r) => [r.gr_no, true])) }));
      for (const r of posted) {
        try {
          await transportLedgersApi.unassign(r.assigned.ledger_id, r.assigned.link_id, { user_id: userId, reason: 'Hub status badla' });
        } catch (err) {
          setMsgs((m) => ({ ...m, [r.gr_no]: { error: `Ledger se nahi hata: ${err.message}` } }));
        }
      }
    }
    await post(items, okText);
  };

  // ── bulk ──
  const crossingItem = (r) => (r.assigned ? { gr_no: r.gr_no, status: 'crossing_done' } : { gr_no: r.gr_no, status: 'crossing_done', transport_id: r.suggested.transport_id });
  const bulkCrossing = () => {
    const local = picked.filter(isLocal);
    if (local.length) customAlert(`${local.length} Kanpur bilty crossing nahi hoti — unhe Godown mein mark karo`, 'warning');
    const rest = picked.filter((r) => !isLocal(r));
    const ok = rest.filter((r) => r.assigned || r.suggested?.transport_id);
    const without = rest.filter((r) => !r.assigned && !r.suggested?.transport_id);
    if (without.length) customAlert(`${without.length} bilty ka transport nahi mila (${without.map((r) => r.gr_no).join(', ')}) — Transport cell se chuno`, 'warning');
    save(ok.map(crossingItem));
  };
  const bulk = (status) => save(picked.map((r) => ({ gr_no: r.gr_no, status })));

  const autoRows = pendingAll.filter((r) => !isLocal(r) && (r.assigned || r.suggested?.transport_id));
  const localPending = pendingAll.filter(isLocal);
  const openAll = () => {
    const transports = new Set(autoRows.map((r) => r.assigned?.ledger_name || r.suggested?.transport_name));
    setConfirmAll({ count: autoRows.length, transports: transports.size, left: pendingAll.length - autoRows.length - localPending.length, local: localPending.length });
  };

  const hl = new Set(highlight);
  const toggleSection = (list) => {
    const all = list.length > 0 && list.every((r) => selected[r.gr_no]);
    setSelected((s) => { const n = { ...s }; list.forEach((r) => { if (all) delete n[r.gr_no]; else n[r.gr_no] = true; }); return n; });
  };

  // ── one row (both tables) ──
  const renderRow = (r, rowKey) => {
    const k = hubKey(r);
    const local = isLocal(r);
    const m = msgs[r.gr_no] || {};
    const pf = pfOf(r);
    const src = SOURCE_TAG[r.suggested?.source];
    const locked = !!r.assigned;
    return (
      <tr key={rowKey} className={`${hl.has(r.gr_no) ? 'bg-amber-100 ring-2 ring-inset ring-amber-400' : ROW_TONE[k]} ${selected[r.gr_no] ? 'outline outline-2 -outline-offset-2 outline-gray-900/40' : ''} align-top`}>
        <td className="px-3 py-2.5">
          <input type="checkbox" className="w-4 h-4 accent-gray-900" checked={!!selected[r.gr_no]}
            onChange={(e) => setSelected((s) => ({ ...s, [r.gr_no]: e.target.checked }))} />
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <p className="text-[15px] font-extrabold">{r.gr_no}{r.bilty_type === 'manual' && <span className="ml-1 text-[9px] text-amber-700">M</span>}</p>
          <p className={`text-[10px] font-bold uppercase ${r.payment_mode === 'paid' ? 'text-blue-700' : 'text-emerald-700'}`}>{r.payment_mode}</p>
          {proofBadges(r).map((p) => <span key={p} className="block w-fit mt-0.5 px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[9px] font-semibold">{p}</span>)}
        </td>
        <td className="px-3 py-2.5 font-bold">{r.station || '-'}</td>
        <td className="px-3 py-2.5 max-w-[190px]">
          <p className="font-semibold truncate" title={r.consignee}>{r.consignee || '-'}</p>
          <p className="text-[11px] text-gray-600 truncate" title={r.consignor}>{r.consignor}</p>
        </td>
        <td className="px-3 py-2.5 text-right font-bold">
          {k === 'short' ? <span className="text-rose-700">{r.hub?.received_packages}/{r.packages}</span> : r.packages}
          <p className="text-[10px] font-normal">{r.weight ? `${r.weight} kg` : ''}</p>
        </td>
        <td className="px-3 py-2.5 text-right font-bold">{formatINR(Number(r.to_pay_amount) || r.paid_amount)}</td>
        <td className="px-3 py-2.5 text-right whitespace-nowrap">
          <p className={Number(r.estimate?.kaat) ? '' : 'text-amber-700 font-bold'}>{formatINR(r.estimate?.kaat)}</p>
          <p className={`text-[11px] font-bold ${pf >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatINR(Math.abs(pf))} {pf >= 0 ? 'Dr' : 'Cr'}</p>
        </td>
        <td className="px-3 py-2.5">
          {local ? (
            <div>
              <span className="inline-block px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-extrabold">🏠 Kanpur — local delivery</span>
              <p className="text-[10px] mt-0.5">crossing nahi, godown se delivery</p>
            </div>
          ) : k === 'pending' ? (
            <div className="flex items-center gap-1">
              <div className="flex-1 min-w-0">
                <TransportPicker label={locked ? r.assigned?.ledger_name : r.suggested?.transport_name} value={null} disabled={locked}
                  stationCityId={r.station_city_id} placeholder="Transport chuno"
                  onChange={(o) => save([{ gr_no: r.gr_no, status: 'crossing_done', transport_id: o.transport_id || o.id }])} />
              </div>
              {src && !locked && <span className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold whitespace-nowrap ${src.cls}`}>{src.label}</span>}
            </div>
          ) : (
            <div>
              <p className="font-bold">{r.hub?.transport_name || r.assigned?.ledger_name || (k === 'crossing_done' ? '-' : <span className="text-gray-500 font-normal">—</span>)}</p>
              {locked ? <p className="text-[10px] font-bold text-emerald-700">✓ ledger: {r.assigned.ledger_name}</p>
                : k === 'crossing_done' ? <p className="text-[10px] font-bold text-amber-700">ledger mein nahi</p> : null}
            </div>
          )}
        </td>
        <td className="px-3 py-2.5">
          <HubStatusCell row={r} local={local} busy={!!busy[r.gr_no]} save={(items) => save(items)} />
          {!local && (m.ledger_pending || (k === 'crossing_done' && !locked && !Number(r.estimate?.kaat))) && (
            <button onClick={() => setKaatRows([r])}
              className="mt-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold">
              <AlertTriangle className="w-3 h-3" /> Ledger pending{m.ledger_pending ? `: ${m.ledger_pending}` : ': no kaat'} → <Calculator className="w-3 h-3" /> Add kaat
            </button>
          )}
          {m.warning && <p className="mt-1 text-[11px] font-semibold text-amber-800 max-w-[260px]">⚠ {m.warning}</p>}
          {m.error && <p className="mt-1 text-[11px] font-semibold text-rose-700 max-w-[260px]">✗ {m.error}</p>}
        </td>
      </tr>
    );
  };

  const renderHead = (list) => (
    <thead className="bg-gray-100 text-[11px] uppercase tracking-wide">
      <tr>
        <th className="px-3 py-2.5 w-8">
          <input type="checkbox" className="w-4 h-4 accent-gray-900" checked={list.length > 0 && list.every((r) => selected[r.gr_no])} onChange={() => toggleSection(list)} />
        </th>
        <th className="text-left px-3 py-2.5 font-bold">GR</th>
        <th className="text-left px-3 py-2.5 font-bold">Station</th>
        <th className="text-left px-3 py-2.5 font-bold">Consignee</th>
        <th className="text-right px-3 py-2.5 font-bold">Pkg</th>
        <th className="text-right px-3 py-2.5 font-bold">Amount</th>
        <th className="text-right px-3 py-2.5 font-bold">Kaat / pf</th>
        <th className="text-left px-3 py-2.5 font-bold w-60">Transport</th>
        <th className="text-left px-3 py-2.5 font-bold">Status</th>
      </tr>
    </thead>
  );

  const crossed = doneCounts.crossing_done || 0;
  const problems = (doneCounts.in_godown || 0) + (doneCounts.short || 0) + (doneCounts.not_received || 0);

  return (
    <div className="space-y-5">
      {kaatRows && <AddKaatModal rows={kaatRows} userId={userId} onClose={() => setKaatRows(null)} onDone={() => { setKaatRows(null); onChanged?.(); }} />}

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="GR, station, party, transport"
            className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-xl text-sm text-black bg-white" />
        </div>
        {localPending.length > 0 && (
          <button onClick={() => save(localPending.map((r) => ({ gr_no: r.gr_no, status: 'in_godown' })), `${localPending.length} Kanpur bilty godown mein`)}
            className="ml-auto inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold"
            title="Saari pending Kanpur bilty → Godown mein hai">
            <Warehouse className="w-4 h-4" /> Kanpur sab godown mein ({localPending.length})
          </button>
        )}
        <button onClick={openAll} disabled={!autoRows.length}
          className={`${localPending.length ? '' : 'ml-auto '}inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-40`}>
          <Zap className="w-4 h-4" /> Sab crossing done ({autoRows.length})
        </button>
      </div>

      {loading ? (
        <div className="py-14 text-center bg-white rounded-2xl border border-gray-200"><Loader2 className="w-7 h-7 mx-auto animate-spin text-emerald-600" /></div>
      ) : (
        <>
          {/* ── TOP: marked ── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 flex items-center gap-3 flex-wrap">
              <button onClick={() => setDoneOpen((o) => !o)} className="inline-flex items-center gap-2">
                {doneOpen ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <h3 className="text-lg font-extrabold">Ho gaye ({doneAll.length})</h3>
              </button>
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold">✓ {crossed} crossing</span>
              {problems > 0 && <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-extrabold">⚠ {problems} godown / short / nahi aaya</span>}
              <div className="ml-auto flex flex-wrap gap-1">
                {DONE_FILTERS.filter(([k]) => k === 'all' || doneCounts[k]).map(([k, l]) => (
                  <button key={k} onClick={() => { setDoneFilter(k); setDoneOpen(true); }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold border ${doneFilter === k ? (HUB_STATUS[k]?.badge || 'bg-gray-900 text-white border-gray-900') : 'bg-white border-gray-300 hover:bg-gray-50'}`}>
                    {l} {doneCounts[k] || 0}
                  </button>
                ))}
              </div>
            </div>
            {doneOpen && (
              doneRows.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm">{doneAll.length ? 'Is filter mein kuch nahi' : 'Abhi koi bilty mark nahi hui — neeche Pending se shuru karo'}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    {renderHead(doneRows)}
                    <tbody className="divide-y divide-white">{doneRows.map((r) => renderRow(r, `d-${r.bilty_type || ''}-${r.gr_no}`))}</tbody>
                  </table>
                </div>
              )
            )}
          </div>

          {/* ── BOTTOM: pending ── */}
          <div className="bg-white rounded-2xl border-2 border-amber-300 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-amber-200 bg-amber-50 flex items-center gap-3 flex-wrap">
              <Clock className="w-5 h-5 text-amber-700" />
              <h3 className="text-lg font-extrabold">Pending / baaki ({pendingAll.length})</h3>
              <span className="text-sm text-amber-900">abhi touch nahi hui — Crossing / Godown / Short / Nahi aaya mark karo</span>
            </div>
            {pendingRows.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-lg font-extrabold text-emerald-700">✓ Koi pending bilty nahi</p>
                {pendingAll.length === 0 && ordered.length > 0 && <p className="text-sm">Sab mark ho gayi — upar <b>Complete challan</b> dabao</p>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  {renderHead(pendingRows)}
                  <tbody className="divide-y divide-gray-100">{pendingRows.map((r) => renderRow(r, `p-${r.bilty_type || ''}-${r.gr_no}`))}</tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* sticky bulk bar */}
      {picked.length > 0 && (
        <div className="sticky bottom-0 z-20">
          <div className="bg-gray-900 text-white rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-2 flex-wrap">
            <p className="font-extrabold mr-2">{picked.length} selected</p>
            <button onClick={bulkCrossing} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-extrabold"><Check className="w-4 h-4" /> Crossing done</button>
            <button onClick={() => bulk('in_godown')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-extrabold"><Warehouse className="w-4 h-4" /> Godown mein hai</button>
            <button onClick={() => bulk('not_received')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-sm font-extrabold"><XCircle className="w-4 h-4" /> Nahi aaya</button>
            <button onClick={() => bulk(null)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/40 hover:bg-white/10 text-sm font-bold"><Eraser className="w-4 h-4" /> Pending karo</button>
            <button onClick={() => setSelected({})} className="ml-auto p-2 rounded-xl hover:bg-white/10"><X className="w-5 h-5" /></button>
          </div>
        </div>
      )}

      {/* confirm: sab crossing */}
      {confirmAll && (
        <Sheet title="Sab crossing done?" icon={<Zap className="w-5 h-5 text-emerald-600" />} onClose={() => setConfirmAll(null)}>
          <p className="text-base"><b>{confirmAll.count} bilties → {confirmAll.transports} transports</b> (suggested transport ko).</p>
          {confirmAll.left > 0 && <p className="mt-1 text-sm text-amber-800 font-semibold">Baaki {confirmAll.left} pending rahengi (transport nahi mila).</p>}
          {confirmAll.local > 0 && <p className="mt-1 text-sm text-blue-800 font-semibold">{confirmAll.local} Kanpur bilty isme shamil nahi (wo godown mein jaati hain).</p>}
          <p className="mt-1 text-sm">Ye bilties un transport ke ledger mein post ho jayengi.</p>
          <div className="mt-5 flex gap-3">
            <button onClick={() => setConfirmAll(null)} className="flex-1 py-3 rounded-xl border border-gray-300 font-bold">Cancel</button>
            <button onClick={() => { setConfirmAll(null); save(autoRows.map(crossingItem), `${autoRows.length} bilty crossing done`); }}
              className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">Haan, crossing done</button>
          </div>
        </Sheet>
      )}

      {/* confirm: posted bilty moved away from its transport */}
      {ledgerAsk && (
        <Sheet title="Ledger se bhi hatayein?" icon={<AlertTriangle className="w-5 h-5 text-amber-600" />} onClose={() => setLedgerAsk(null)}>
          <p className="text-sm">Ye bilty transport ke ledger mein <b>post ho chuki hai</b>:</p>
          <ul className="mt-2 text-sm border border-gray-200 rounded-lg divide-y max-h-40 overflow-y-auto">
            {ledgerAsk.posted.map((r) => <li key={r.gr_no} className="px-3 py-1.5 flex justify-between"><b>{r.gr_no}</b><span>{r.assigned.ledger_name}</span></li>)}
          </ul>
          <p className="mt-2 text-sm">Agar bilty us transport ko <b>nahi gayi</b>, to ledger se hata do (entry cancel hogi).</p>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button onClick={() => runLedgerAsk(false)} className="py-3 rounded-xl border border-gray-300 font-bold text-sm">Sirf status badlo</button>
            <button onClick={() => runLedgerAsk(true)} className="py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm">Haan, ledger se hata do</button>
          </div>
          <button onClick={() => setLedgerAsk(null)} className="mt-2 w-full py-2 text-sm font-bold">Cancel</button>
        </Sheet>
      )}
    </div>
  );
}

function Sheet({ title, icon, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <div className="bg-white text-black rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md p-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xl font-extrabold flex items-center gap-2">{icon} {title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
