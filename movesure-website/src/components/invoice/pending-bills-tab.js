'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Loader2, Link2, Search, Lightbulb, CheckCircle } from 'lucide-react';
import { useAuth } from '../../app/utils/auth';
import { getPendingBills, fmtDate, money } from './bilty-link-api';
import { AdvanceBadge, ApiNotice } from './bill-badges';
import LinkBiltyModal, { linkWithConfirm } from './link-bilty-modal';

// Bills not on any bilty (advance bills + bills made before linking existed), with suggested bilties
export default function PendingBillsTab({ tenants = [], onCount }) {
  const { user } = useAuth();
  const [onlyAdvance, setOnlyAdvance] = useState(false);
  const [tenantId, setTenantId] = useState('');
  const [search, setSearch] = useState('');
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [findFor, setFindFor] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const r = await getPendingBills({ tenant_id: tenantId, only_advance: onlyAdvance || undefined });
    setRes(r);
    if (r.ok) onCount?.(r.json.count ?? (r.data || []).length);
    setLoading(false);
  }, [tenantId, onlyAdvance, onCount]);

  useEffect(() => { load(); }, [load]);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 4000); };

  const rows = useMemo(() => {
    const list = res?.ok ? (res.data || []) : [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((b) => [b.invoice_no, b.seller_name, b.buyer_name, b.pvt_marks].some((v) => (v || '').toLowerCase().includes(q)));
  }, [res, search]);

  const link = async (bill, s) => {
    setBusy(`${bill.id}:${s.station_bilty_id || s.bilty_id}`);
    const out = await linkWithConfirm(bill.id, {
      station_bilty_id: s.station_bilty_id || undefined, bilty_id: s.bilty_id || undefined,
      link_type: 'SUGGESTED', linked_by: user?.id
    });
    setBusy(null);
    if (out.ok) { flash(out.message || 'Linked'); load(); }
    else if (out.message !== 'Not linked') alert(out.message);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50/50">
        <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs font-semibold">
          <button onClick={() => setOnlyAdvance(false)} className={`px-3 py-1 rounded-md ${!onlyAdvance ? 'bg-blue-600 text-white' : 'text-black'}`}>All</button>
          <button onClick={() => setOnlyAdvance(true)} className={`px-3 py-1 rounded-md ${onlyAdvance ? 'bg-purple-600 text-white' : 'text-black'}`}>Advance only</button>
        </div>
        <select value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm bg-white">
          <option value="">All firms</option>
          {tenants.map((t) => <option key={t.id} value={t.id}>{t.company_name}</option>)}
        </select>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-black" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Bill, buyer, marks…"
            className="w-52 border border-gray-200 rounded-lg pl-8 pr-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
        </div>
        <button onClick={load} disabled={loading} className="ml-auto p-1.5 hover:bg-gray-100 rounded-lg text-black">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <span className="text-xs text-black">{rows.length} bill{rows.length === 1 ? '' : 's'} not on any bilty</span>
      </div>

      {toast && <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"><CheckCircle className="h-4 w-4" /> {toast}</div>}
      <div className="px-4 pt-3"><ApiNotice res={res} onRetry={load} /></div>

      {loading ? (
        <div className="flex justify-center py-14"><Loader2 className="h-8 w-8 text-blue-400 animate-spin" /></div>
      ) : res?.ok && rows.length === 0 ? (
        <div className="flex flex-col items-center py-14 text-black"><CheckCircle className="h-10 w-10 mb-2 text-green-200" /><p className="text-sm">Every bill is linked to a bilty</p></div>
      ) : (
        <div className="divide-y divide-gray-100">
          {rows.map((b) => (
            <div key={b.id} className="px-4 py-3 hover:bg-gray-50/60">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <Link href={`/invoice/${b.id}`} className="font-mono font-semibold text-blue-700 hover:underline">{b.invoice_no}</Link>
                <span className="text-xs text-black">{fmtDate(b.invoice_date)}</span>
                <span className="text-black">{(b.seller_name || '').trim()} → <b>{b.buyer_name}</b></span>
                {b.pvt_marks && <span className="text-[11px] font-mono font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-full">{b.pvt_marks}</span>}
                <span className="font-semibold tabular-nums">{money(b.total_amount)}</span>
                {b.is_advance && <AdvanceBadge />}
                {b.status === 'CANCELLED' && <span className="text-[10px] font-bold text-red-600">CANCELLED</span>}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 pl-1">
                {(b.suggested_bilties || []).length > 0
                  ? <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                  : <span className="text-xs text-black">No matching bilty yet</span>}
                {(b.suggested_bilties || []).slice(0, 4).map((s) => {
                  const key = `${b.id}:${s.station_bilty_id || s.bilty_id}`;
                  return (
                    <span key={key} className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 pl-2 pr-1 py-0.5 text-xs">
                      <span><b>{s.gr_no}</b> {s.station} · {s.packages} pkg{s.pvt_marks ? ` · ${s.pvt_marks}` : ''}{s.consignor ? ` · ${s.consignor}` : ''}</span>
                      <span className={`font-semibold ${s.score >= 80 ? 'text-green-700' : 'text-amber-700'}`}>{s.score}</span>
                      <button onClick={() => link(b, s)} disabled={!!busy}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                        {busy === key ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />} Link
                      </button>
                    </span>
                  );
                })}
                <button onClick={() => setFindFor(b)} className="text-xs font-semibold text-blue-600 hover:underline">Find GR…</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {findFor && (
        <LinkBiltyModal invoice={findFor} userId={user?.id} onClose={() => setFindFor(null)} onLinked={(m) => { flash(m || 'Linked'); load(); }} />
      )}
    </div>
  );
}
