'use client';

import { useState, useEffect } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { cashLedgersApi } from './api';
import { inr } from './helpers';

/**
 * Galla (cash ledger) chooser: KANPUR CASH GALLA · KNP-BRANCH / ALIGARH CASH GALLA · DUBE-PARAO …
 * GET /api/ledger/cash-ledgers?branch_id=… (cached per branch for the session).
 * Preselects the last galla used in this browser, else the branch's default.
 * Hidden when only one galla exists (then nothing is sent → backend uses the branch galla).
 */
const cache = {};
const LAST_KEY = 'accounts:lastGalla';

export function loadCashLedgers(branchId) {
  const key = branchId || '_';
  if (!cache[key]) {
    cache[key] = cashLedgersApi.list(branchId).then((res) => res.data || []).catch((err) => { delete cache[key]; throw err; });
  }
  return cache[key];
}
export function refreshCashLedgers(branchId) { delete cache[branchId || '_']; return loadCashLedgers(branchId); }

export function rememberGalla(id) {
  try { if (id) localStorage.setItem(LAST_KEY, id); } catch (_) { /* ignore */ }
}
function lastGalla() {
  try { return localStorage.getItem(LAST_KEY) || ''; } catch (_) { return ''; }
}

/** Short name for a galla: "ALIGARH CASH GALLA" -> "Aligarh galla" */
export function gallaShort(g) {
  if (!g) return '';
  const n = String(g.name || '').replace(/cash|galla/gi, '').trim();
  return n ? `${n.charAt(0)}${n.slice(1).toLowerCase()} galla` : g.label || g.name;
}

/** Hook: the galla list for a branch. */
export function useCashLedgers(branchId) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let off = false;
    setLoading(true);
    loadCashLedgers(branchId).then((l) => { if (!off) setList(l); }).catch(() => { if (!off) setList([]); }).finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [branchId]);
  return { list, loading };
}

export default function CashLedgerSelect({ branchId, value, onChange, amount, outflow = false, alwaysShow = false, className = '' }) {
  const { list, loading } = useCashLedgers(branchId);
  const last = lastGalla();

  // preselect once the list is in: given value → last used → branch default
  useEffect(() => {
    if (!list.length || value) return;
    const pick = list.find((g) => g.id === last) || list.find((g) => g.is_default) || list[0];
    if (pick) onChange?.(pick.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);

  if (loading) return <Loader2 className="w-4 h-4 animate-spin" />;
  if (list.length <= 1 && !alwaysShow) return null;

  const sel = list.find((g) => g.id === value);
  const bal = sel ? (sel.balance_type === 'cr' ? -1 : 1) * (Number(sel.balance) || 0) : null;
  const short = outflow && sel && Number(amount) > 0 && Number(amount) > bal;

  return (
    <div className={className}>
      <label className="block text-xs font-bold mb-1">Galla <span className="font-normal">(kis cash box se?)</span></label>
      <select value={value || ''} onChange={(e) => { onChange?.(e.target.value); rememberGalla(e.target.value); }}
        className="w-full px-3 py-2.5 border-2 border-amber-300 bg-amber-50 rounded-xl text-sm font-bold text-black focus:ring-2 focus:ring-amber-500">
        {list.map((g) => (
          <option key={g.id} value={g.id}>
            {g.label || g.name} — ₹{inr(g.balance)}{g.is_default ? ' ✓ (default)' : ''}{g.id === last && !g.is_default ? ' (last used)' : ''}
          </option>
        ))}
      </select>
      {sel && <p className="text-[11px] mt-1">₹{inr(bal)} galla mein{sel.id === last ? ' · last used' : ''}</p>}
      {short && (
        <p className="text-[11px] mt-1 font-bold text-amber-800 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> Galla mein sirf ₹{inr(bal)} hai
        </p>
      )}
    </div>
  );
}
