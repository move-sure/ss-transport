'use client';

import { useEffect, useRef, useState } from 'react';
import { Truck, Search, Loader2, Lightbulb, X, Hourglass, Link2, AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { getUnbilled, searchBiltyByGr, suggestBilties, fmtDate, fmtDateTime } from './bilty-link-api';
import { BillStatusBadge, BillChip } from './bill-badges';

const biltyKey = (b) => b?.station_bilty_id || b?.bilty_id || b?.gr_no || '';

function BiltyLine({ b }) {
  return (
    <span className="text-sm text-black">
      <b className="font-mono">{b.gr_no}</b>
      <span className={`ml-1 text-[9px] font-bold ${b.source === 'REGULAR' ? 'text-black' : 'text-orange-600'}`}>{b.source === 'REGULAR' ? 'REG' : 'MAN'}</span>
      {b.station && <> · {b.station}</>}
      {b.pvt_marks && <> · <b>{b.pvt_marks}</b></>}
      {b.packages != null && b.packages !== '' && <> · {b.packages} pkg</>}
      {b.weight ? <> · {b.weight} kg</> : null}
      {b.date && <> · {fmtDate(b.date)}</>}
      <> · {b.challan_no ? `challan ${b.challan_no}` : 'not on a challan yet'}</>
      {b.consignor && <span className="text-black"> · {b.consignor}</span>}
    </span>
  );
}

/**
 * "0 · BILTY" block of the create / edit invoice page.
 * mode: 'bilty' | 'advance'. picked: bilty row (as from the API) or null. forceLink: bilty already has bills, user agreed.
 * links: active links when editing (each can be unlinked).
 */
export default function BiltyPicker({
  mode, setMode, picked, setPicked, setForceLink,
  pvtMarks, sellerName, links = [], onUnlink, onMove, isEdit
}) {
  const [challan, setChallan] = useState(picked?.challan_no || '');
  const [query, setQuery] = useState('');
  const [list, setList] = useState([]);
  const [listMsg, setListMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [suggest, setSuggest] = useState([]);
  const boxRef = useRef(null);

  // close the dropdown on outside click
  useEffect(() => {
    const h = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // pick list: unbilled bilties of the challan, or matching the search
  useEffect(() => {
    if (mode !== 'bilty' || picked || !open) return undefined;
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await getUnbilled({ challan_no: challan.trim() || undefined, search: query.trim() || undefined, limit: 100 });
      setList(r.ok ? (r.data || []) : []);
      setListMsg(r.ok ? '' : r.message);
      setLoading(false);
    }, 350);
    return () => clearTimeout(t);
  }, [mode, picked, open, challan, query]);

  // typed pvt marks, no bilty picked: suggest one
  useEffect(() => {
    if (mode !== 'bilty' || picked || String(pvtMarks || '').trim().length < 2) { setSuggest([]); return undefined; }
    const t = setTimeout(async () => {
      const r = await suggestBilties({ pvt_marks: pvtMarks.trim(), seller_name: sellerName || undefined, days: 45 });
      setSuggest(r.ok ? (r.data || []).filter((b) => !b.already_billed && !b.bill_cancelled).slice(0, 3) : []);
    }, 600);
    return () => clearTimeout(t);
  }, [mode, picked, pvtMarks, sellerName]);

  const choose = (b) => {
    if ((b.bill_status === 'BILL_CANCELLED' || b.bill_cancelled) &&
      !window.confirm(`Bilty ${b.gr_no} had a bill moved off it (bilty lost / cancelled).

Use this bilty anyway?`)) return;
    const billed = b.bill_status === 'BILLED' || b.already_billed || (b.bills || []).length > 0;
    if (billed) {
      const names = (b.bills || []).map((x) => `${x.invoice_no} (${(x.seller_name || '').trim()})`).join(', ');
      if (!window.confirm(`Bilty ${b.gr_no} already has bill(s)${names ? `: ${names}` : ''}.\n\nAdd another bill on this bilty?`)) return;
      setForceLink(true);
    } else {
      setForceLink(false);
    }
    setPicked(b);
    setOpen(false);
    setQuery('');
  };

  // GR typed exactly: search every bilty with that GR, billed ones included
  const findGr = async () => {
    if (!query.trim()) return;
    setLoading(true);
    const r = await searchBiltyByGr(query.trim());
    setList(r.ok ? (r.data || []) : []);
    setListMsg(r.ok ? (r.data || []).length ? '' : `No bilty with GR ${query.trim()}` : r.message);
    setLoading(false);
    setOpen(true);
  };

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 overflow-visible">
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-indigo-100 bg-white/60">
        <span className="p-1.5 rounded-lg text-indigo-600 bg-indigo-100"><Truck className="h-4 w-4" /></span>
        <h2 className="text-sm font-bold text-black">Bilty</h2>
        <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs font-semibold">
          <button type="button" onClick={() => setMode('bilty')} className={`px-3 py-1 rounded-md ${mode === 'bilty' ? 'bg-indigo-600 text-white' : 'text-black'}`}>For a bilty</button>
          <button type="button" onClick={() => { setMode('advance'); setPicked(null); }}
            className={`px-3 py-1 rounded-md inline-flex items-center gap-1 ${mode === 'advance' ? 'bg-purple-600 text-white' : 'text-black'}`}>
            <Hourglass className="h-3 w-3" /> Advance bill (no bilty yet)
          </button>
        </div>
      </div>

      <div className="px-5 py-4 space-y-3">
        {/* Current links (edit) */}
        {isEdit && links.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-black">Linked bilties:</span>
            {links.map((l) => (
              <span key={l.id || l.link_id} className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white pl-2.5 pr-1 py-0.5 text-xs">
                <Link2 className="h-3 w-3 text-indigo-500" />
                <b>{l.gr_no}</b>{l.station && <span className="text-black">{l.station}</span>}{l.challan_no && <span className="text-black">ch {l.challan_no}</span>}
                {l.linked_at && <span className="text-[10px] text-black">attached {fmtDateTime(l.linked_at)}</span>}
                {onMove && (
                  <button type="button" onClick={() => onMove(l)} title="Bilty lost / cancelled: move this bill to a new GR"
                    className="inline-flex items-center gap-0.5 rounded-full px-1.5 text-[10px] font-semibold text-orange-700 hover:bg-orange-100">
                    <ArrowRightLeft className="h-3 w-3" /> Move
                  </button>
                )}
                {onUnlink && <button type="button" onClick={() => onUnlink(l)} title="Unlink" className="rounded-full px-1 text-black hover:bg-red-100 hover:text-red-600">✕</button>}
              </span>
            ))}
          </div>
        )}

        {mode === 'advance' ? (
          <p className="text-sm text-purple-800 bg-purple-50 border border-purple-200 rounded-lg px-3 py-2">
            Saved as an <b>advance bill</b>. It shows in <b>Pending bills</b> until you link it to its bilty.
          </p>
        ) : picked ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2">
            <BiltyLine b={picked} />
            {(picked.bills || []).map((x) => <BillChip key={x.id} bill={x} />)}
            <button type="button" onClick={() => { setPicked(null); setForceLink(false); setOpen(true); }} className="ml-auto text-xs font-semibold text-blue-600 hover:underline">✎ change</button>
            <button type="button" onClick={() => { setPicked(null); setForceLink(false); }} title="Clear" className="text-black hover:text-red-600"><X className="h-4 w-4" /></button>
          </div>
        ) : (
          <>
            <div ref={boxRef} className="relative flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-black" />
                <input value={query} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); findGr(); } }}
                  placeholder={isEdit && links.length ? '+ Link another bilty: GR no / pvt marks / station…' : 'GR no / pvt marks / station…  (Enter = find exact GR)'}
                  className="w-full border border-gray-200 rounded-lg pl-8 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400" />
              </div>
              <input value={challan} onChange={(e) => { setChallan(e.target.value); setOpen(true); }} placeholder="Challan (optional)"
                className="w-40 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400" />

              {open && (
                <div className="absolute z-40 top-full left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-2xl">
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-black border-b">
                    {challan.trim() ? `Bilties without a bill on challan ${challan.trim()}` : 'Manual bilties without a bill (last 15 days)'}
                  </div>
                  {loading ? (
                    <div className="flex justify-center py-5"><Loader2 className="h-5 w-5 animate-spin text-indigo-500" /></div>
                  ) : listMsg ? (
                    <p className="px-3 py-3 text-xs text-amber-700">{listMsg}</p>
                  ) : list.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-black">Nothing found. Press Enter to search every bilty with this GR.</p>
                  ) : list.map((b, i) => (
                    <button type="button" key={`${biltyKey(b)}-${i}`} onMouseDown={() => choose(b)}
                      className="flex w-full items-center gap-2 border-b border-gray-50 px-3 py-2 text-left hover:bg-indigo-50">
                      <BiltyLine b={b} />
                      {b.bill_status && b.bill_status !== 'NO_BILL' && <span className="ml-auto"><BillStatusBadge status={b.bill_status} /></span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {suggest.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" /><span className="text-black">Looks like:</span>
                {suggest.map((b) => (
                  <button type="button" key={biltyKey(b)} onClick={() => choose(b)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 hover:bg-amber-100">
                    <b>{b.gr_no}</b> {b.station} · {b.packages} pkg · <span className="font-semibold text-green-700">{b.score}</span> <span className="text-blue-700 font-semibold">Use</span>
                  </button>
                ))}
              </div>
            )}

            {!isEdit && (
              <p className="flex items-center gap-1.5 text-[11px] text-black">
                <AlertTriangle className="h-3 w-3 text-amber-500" /> No bilty picked: the bill is saved without a link. Pick one, or choose Advance bill.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
