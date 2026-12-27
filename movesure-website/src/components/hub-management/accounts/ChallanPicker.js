'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, ChevronDown, AlertTriangle, X } from 'lucide-react';
import supabase from '@/app/utils/supabase';
import { challansApi } from './api';

/**
 * Challan dropdown + search for Bhada jodo / Kaam jodo.
 * Uses GET /api/ledger/challans; until that endpoint is deployed it falls
 * back to reading Supabase challan_details (challan-no search only).
 *
 * mode: 'bhada' | 'labour' — which "already added" warning to show
 * ledgerId: the driver / labour ledger the form is for → sent as ledger_id, so
 *   bhada_added / labour_added mean "THIS ledger already has it" (other ledgers come back as info)
 * onSelect(challan) → full challan object ({ challan_no, truck_number, driver_name, … })
 * onClear() → field emptied
 */

const fmtDate = (d) => {
  if (!d) return '';
  const s = String(d).slice(0, 10).split('-');
  return s.length === 3 ? `${s[2]}-${s[1]}` : d;
};

const SB_SELECT = 'id, challan_no, date, dispatch_date, is_dispatched, truck:trucks(truck_number), driver:staff!challan_details_driver_id_fkey(name, mobile_number)';

function fromSupabase(r) {
  const truck = r.truck?.truck_number || '';
  const driver = r.driver?.name || '';
  const date = (r.dispatch_date || r.date || '').slice(0, 10);
  return {
    id: r.id, challan_no: r.challan_no, date: r.date, dispatch_date: r.dispatch_date,
    is_dispatched: !!r.is_dispatched, truck_number: truck, driver_name: driver, driver_mobile: r.driver?.mobile_number,
    label: ['Challan ' + r.challan_no, truck, driver, date].filter(Boolean).join(' · '),
    _fallback: true,
  };
}

async function sbSearch(q) {
  let query = supabase.from('challan_details').select(SB_SELECT).eq('is_active', true)
    .order('date', { ascending: false }).order('challan_no', { ascending: false }).limit(30);
  if (q) query = query.ilike('challan_no', `%${q}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(fromSupabase);
}

async function sbGet(no) {
  const padded = /^\d+$/.test(no) ? no.padStart(4, '0') : no;
  const { data } = await supabase.from('challan_details').select(SB_SELECT)
    .in('challan_no', [...new Set([no, padded])]).limit(1);
  return data?.[0] ? fromSupabase(data[0]) : null;
}

let apiMissing = false; // remembered for the session once the endpoint 404s as "not deployed"

export async function searchChallans(q, branchId, ledgerId) {
  if (!apiMissing) {
    try {
      const res = await challansApi.search({ q: q || undefined, branch_id: branchId || undefined, ledger_id: ledgerId || undefined, limit: 30 });
      return res.data || [];
    } catch (err) {
      if (!err.notDeployed) throw err;
      apiMissing = true;
    }
  }
  return sbSearch(q);
}

/** Full challan (with total_weight / total_packages when the API is live). null = not found. */
export async function getChallan(no, branchId, ledgerId) {
  if (!apiMissing) {
    try {
      const res = await challansApi.get(no, { branch_id: branchId || undefined, ledger_id: ledgerId || undefined });
      return res.data || null;
    } catch (err) {
      if (err.status === 404 && !err.notDeployed) return null;
      if (!err.notDeployed) throw err;
      apiMissing = true;
    }
  }
  return sbGet(no);
}

const inrShort = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** "Already added" for THIS ledger (amber) — never blocks saving. */
export function challanWarning(c, mode) {
  if (!c) return null;
  if (mode === 'bhada' && c.bhada_added) return `Is driver ka bhada pehle se juda hai${c.bhada_vouchers?.length ? ` (${c.bhada_vouchers.join(', ')})` : ''}`;
  if (mode === 'labour' && c.labour_added) return `Is labour ka kaam pehle se juda hai${c.labour_vouchers?.length ? ` (${c.labour_vouchers.join(', ')})` : ''}`;
  return null;
}

/** Entries on OTHER ledgers for this challan (grey info, normal: loading vs unloading). */
export function challanOtherInfo(c, mode) {
  const list = (mode === 'bhada' ? c?.bhada_other_ledgers : c?.labour_other_ledgers) || [];
  return list.map((e) => `${e.ledger_name || 'Other ledger'}: ₹${inrShort(e.amount)}${e.voucher_no ? ` (${e.voucher_no})` : ''}`);
}

export default function ChallanPicker({ value, mode = 'bhada', branchId = null, ledgerId = null, onSelect, onClear, autoFocus }) {
  const [text, setText] = useState(value || '');
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hi, setHi] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => { setText(value || ''); }, [value]);

  // close on outside click
  useEffect(() => {
    const h = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // load / search (debounced 250ms)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const rows = await searchChallans(text.trim(), branchId, ledgerId);
        if (!cancelled) { setItems(rows); setHi(0); }
      } catch (_) {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [text, open, branchId, ledgerId]);

  const pick = useCallback((c) => {
    setText(c.challan_no);
    setOpen(false);
    setNotFound(false);
    onSelect?.(c);
  }, [onSelect]);

  // Enter on a number not in the list → look it up directly
  const lookupTyped = async () => {
    const no = text.trim();
    if (!no) return;
    setLoading(true);
    try {
      const c = await getChallan(no, branchId, ledgerId);
      if (c) pick(c);
      else { setNotFound(true); setOpen(false); onSelect?.({ challan_no: no, _notFound: true }); }
    } catch (_) {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const exact = items.find((c) => c.challan_no === text.trim());
      if (open && items[hi] && !exact) pick(items[hi]);
      else if (exact) pick(exact);
      else lookupTyped();
    } else if (e.key === 'Escape') setOpen(false);
  };


  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <input
          value={text}
          autoFocus={autoFocus}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setText(e.target.value); setOpen(true); setNotFound(false); }}
          onKeyDown={onKeyDown}
          placeholder="Challan no ya truck no…"
          className="w-full pl-3 pr-16 py-2.5 border border-gray-300 rounded-xl text-lg font-bold text-black focus:ring-2 focus:ring-blue-500"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {loading && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
          {text && (
            <button type="button" onClick={() => { setText(''); setNotFound(false); setOpen(true); onClear?.(); }} className="p-1 rounded hover:bg-gray-100">
              <X className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={() => setOpen((o) => !o)} className="p-1 rounded hover:bg-gray-100"><ChevronDown className="w-4 h-4" /></button>
        </div>
      </div>

      {notFound && (
        <p className="text-xs mt-1 font-semibold text-amber-800 flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5" /> Challan nahi mila — phir bhi save kar sakte ho
        </p>
      )}

      {open && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-gray-300 rounded-xl shadow-xl max-h-72 overflow-y-auto">
          {!loading && items.length === 0 && (
            <div className="px-4 py-3 text-sm">
              Koi challan nahi mila.{text.trim() && <> <button type="button" onClick={lookupTyped} className="font-bold text-blue-700 underline">“{text.trim()}” dhoondo</button></>}
            </div>
          )}
          {items.map((c, i) => {
            const warn = challanWarning(c, mode);
            const others = challanOtherInfo(c, mode);
            return (
              <button type="button" key={c.id || c.challan_no} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)} onMouseEnter={() => setHi(i)}
                className={`w-full text-left px-4 py-2.5 border-b border-gray-100 last:border-0 ${i === hi ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                <p className="text-sm font-bold text-black">
                  {c.label || `Challan ${c.challan_no}`}
                  {!c.label && c.date && ` · ${fmtDate(c.date)}`}
                  {c.is_dispatched === false && <span className="ml-1 font-normal text-gray-600">(not dispatched)</span>}
                </p>
                {warn && <p className="text-xs font-bold text-amber-800 flex items-center gap-1 mt-0.5"><AlertTriangle className="w-3 h-3" /> {warn}</p>}
                {others.map((o) => <p key={o} className="text-xs text-gray-600 mt-0.5">ℹ {o}</p>)}
                <span role="link" tabIndex={-1}
                  onClick={(e) => { e.stopPropagation(); window.open(`/hub-management/accounts/challans/${encodeURIComponent(c.challan_no)}`, '_blank'); }}
                  className="text-[11px] font-bold text-indigo-700 hover:underline">Hisab ▸</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
