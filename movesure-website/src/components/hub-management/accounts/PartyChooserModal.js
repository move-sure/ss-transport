'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Loader2, Search, Truck, Users } from 'lucide-react';
import { driversApi, labourApi } from './api';
import { inr, balanceText, TONE_TEXT } from './helpers';

/**
 * Pick the driver / labour ledger before adding an entry from Challan Hisab.
 * kind: 'driver' | 'labour'
 * prefer: 'load' | 'unload' | null — labour ledgers whose name matches come first (others behind "Sab dikhao")
 * hints: strings (truck no, driver name) — drivers whose name contains one come first
 */
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function matchesType(name, prefer) {
  const n = String(name || '').toLowerCase();
  if (prefer === 'unload') return n.includes('unload');
  if (prefer === 'load') return n.includes('load') && !n.includes('unload');
  return true;
}

export default function PartyChooserModal({ isOpen, onClose, kind = 'driver', prefer = null, hints = [], branchId, title, onPick }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!isOpen || !branchId) return;
    setQ(''); setShowAll(false); setError(null);
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await (kind === 'driver' ? driversApi.list(branchId) : labourApi.list(branchId));
        if (!cancelled) setList(res.data || []);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Load nahi hua');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isOpen, branchId, kind]);

  const { top, rest } = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const hs = hints.map(norm).filter((h) => h.length >= 3);
    const base = list.filter((p) => !qq || p.name.toLowerCase().includes(qq) || String(p.phone || '').includes(qq));
    const isTop = (p) => {
      if (kind === 'labour') return prefer ? matchesType(p.name, prefer) : true;
      const n = norm(p.name);
      return hs.some((h) => n.includes(h) || n.includes(h.slice(-4)));
    };
    return { top: base.filter(isTop), rest: base.filter((p) => !isTop(p)) };
  }, [list, q, hints, kind, prefer]);

  if (!isOpen) return null;
  const Icon = kind === 'driver' ? Truck : Users;
  const shown = showAll || !top.length ? [...top, ...rest] : top;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <div className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className="w-6 h-6 text-blue-700" />
            <div>
              <h3 className="text-lg font-extrabold">{title || (kind === 'driver' ? 'Kis driver ka bhada?' : 'Kis labour ka kaam?')}</h3>
              <p className="text-xs">{kind === 'driver' ? 'choose the driver / truck owner' : prefer === 'load' ? 'loading labour ledgers first' : prefer === 'unload' ? 'unloading labour ledgers first' : 'choose the labour ledger'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 border-b border-gray-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Naam ya phone…"
              className="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-xl text-base text-black" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading && <div className="p-8 text-center"><Loader2 className="w-6 h-6 mx-auto animate-spin text-blue-600" /></div>}
          {error && <p className="p-4 text-sm font-semibold text-red-700">{error}</p>}
          {!loading && !error && shown.length === 0 && (
            <p className="p-6 text-center text-sm">Koi ledger nahi mila. Pehle {kind === 'driver' ? 'Truck Bhada' : 'Labour'} screen par &quot;+ Naya&quot; se banao.</p>
          )}
          {shown.map((p) => {
            const b = balanceText(p.balance_type, p.balance);
            return (
              <button key={p.id} onClick={() => onPick(p)} className="w-full text-left px-5 py-3 border-b border-gray-100 hover:bg-blue-50 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center font-extrabold">{p.name?.[0]?.toUpperCase()}</div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold truncate">{p.name}</p>
                  {p.phone && <p className="text-xs">{p.phone}</p>}
                </div>
                <p className={`text-sm font-bold ${TONE_TEXT[b.tone]}`}>{Number(p.balance) ? `₹${inr(p.balance)}` : ''}</p>
              </button>
            );
          })}
          {!showAll && top.length > 0 && rest.length > 0 && (
            <button onClick={() => setShowAll(true)} className="w-full py-3 text-sm font-bold text-blue-800 hover:bg-gray-50">Sab dikhao ({rest.length} aur)</button>
          )}
        </div>
      </div>
    </div>
  );
}
