'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, Loader2, ChevronRight, Truck, Search } from 'lucide-react';
import { getChallans, fmtDate, money, daysAgo, iso } from './bilty-link-api';
import { ApiNotice } from './bill-badges';

// Challan picker: bill counts per challan (GET /api/invoice/challans)
export default function ChallansTab() {
  const router = useRouter();
  const [from, setFrom] = useState(daysAgo(10));
  const [to, setTo] = useState(iso(new Date()));
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [jump, setJump] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setRes(await getChallans({ from_date: from, to_date: to }));
    setLoading(false);
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const rows = res?.ok ? (res.data || []) : [];
  const totals = rows.reduce((t, c) => ({
    bilties: t.bilties + (c.total_bilties || 0), noBill: t.noBill + (c.no_bill || 0),
    bills: t.bills + (c.bills_used || 0), amount: t.amount + Number(c.bills_amount || 0)
  }), { bilties: 0, noBill: 0, bills: 0, amount: 0 });

  const open = (no) => router.push(`/invoice/challan/${encodeURIComponent(no)}`);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50/50">
        <label className="text-xs text-black">From</label>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
        <label className="text-xs text-black">To</label>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm" />
        <form onSubmit={(e) => { e.preventDefault(); if (jump.trim()) open(jump.trim()); }} className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-black" />
          <input value={jump} onChange={(e) => setJump(e.target.value)} placeholder="Open challan no…"
            className="w-40 border border-gray-200 rounded-lg pl-8 pr-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
        </form>
        <button onClick={load} disabled={loading} className="ml-auto p-1.5 hover:bg-gray-100 rounded-lg text-black">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        {rows.length > 0 && (
          <span className="text-xs text-black">
            {rows.length} challans · {totals.bilties} bilties · <b className="text-red-600">{totals.noBill} no bill</b> · {totals.bills} bills · {money(totals.amount)}
          </span>
        )}
      </div>

      <div className="p-4"><ApiNotice res={res} onRetry={load} /></div>

      {loading ? (
        <div className="flex justify-center py-14"><Loader2 className="h-8 w-8 text-blue-400 animate-spin" /></div>
      ) : res?.ok && rows.length === 0 ? (
        <div className="flex flex-col items-center py-14 text-black"><Truck className="h-10 w-10 mb-2 text-gray-200" /><p className="text-sm">No challans in this period</p></div>
      ) : rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-y border-gray-100 text-xs font-semibold text-black uppercase">
              <tr>
                {['Challan', 'Date', 'Bilties', 'Manual', 'Billed', 'Party only', 'No bill', 'Bills', 'Amount', ''].map((h) => (
                  <th key={h} className={`px-4 py-2.5 whitespace-nowrap ${['Challan', 'Date', ''].includes(h) ? 'text-left' : 'text-right'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map((c) => (
                <tr key={c.challan_no} onClick={() => open(c.challan_no)} className="cursor-pointer hover:bg-blue-50/40">
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">
                    {c.challan_no}
                    {c.is_dispatched && <span className="ml-2 text-[10px] font-sans font-semibold text-green-700 bg-green-50 px-1.5 py-0.5 rounded">DISPATCHED</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-black">{fmtDate(c.date)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{c.total_bilties}</td>
                  <td className="px-4 py-3 text-right text-black">{c.manual_bilties}</td>
                  <td className="px-4 py-3 text-right text-green-700 font-semibold">{c.billed || 0}</td>
                  <td className="px-4 py-3 text-right text-black">{c.party_only || 0}</td>
                  <td className="px-4 py-3 text-right">
                    {c.no_bill > 0
                      ? <span className="inline-block min-w-[28px] text-center px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-xs">{c.no_bill}</span>
                      : <span className="text-black">0</span>}
                    {c.not_found > 0 && <span className="ml-1 text-[10px] text-amber-600">+{c.not_found} ?</span>}
                  </td>
                  <td className="px-4 py-3 text-right">{c.bills_used || 0}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{money(c.bills_amount)}</td>
                  <td className="px-4 py-3 text-right text-black"><ChevronRight className="h-4 w-4 inline" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
