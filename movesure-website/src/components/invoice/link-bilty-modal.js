'use client';

import { useEffect, useState } from 'react';
import { X, Search, Loader2, Link2, ArrowRightLeft } from 'lucide-react';
import { searchBiltyByGr, suggestBilties, linkBilty, moveBilty, biltyRef, fmtDate } from './bilty-link-api';
import { BillStatusBadge, ApiNotice } from './bill-badges';

// Link a bill to a bilty. If the bilty already has bills (409) the user is asked before adding another.
// Resolves { ok, message, res }
export async function linkWithConfirm(invoiceId, body) {
  let res = await linkBilty(invoiceId, body);
  if (!res.ok && res.status === 409 && !res.json.already_linked) {
    const existing = (res.json.existing_bills || []).map((b) => `${b.invoice_no} (${(b.seller_name || '').trim()})`).join(', ');
    if (window.confirm(`${res.message}\n\nExisting: ${existing || '-'}\n\nAdd this bill to the same bilty anyway?`)) {
      res = await linkBilty(invoiceId, { ...body, force: true });
    } else {
      return { ok: false, message: 'Not linked', res };
    }
  }
  return { ok: res.ok, message: res.message, res };
}

// Move the bill from its current link to a new bilty. 409 = new bilty already has bills -> ask, resend with force.
export async function moveWithConfirm(invoiceId, linkId, body) {
  let res = await moveBilty(invoiceId, linkId, body);
  if (!res.ok && res.status === 409 && (res.json.existing_bills || []).length) {
    const existing = res.json.existing_bills.map((b) => `${b.invoice_no} (${(b.seller_name || '').trim()})`).join(', ');
    if (!window.confirm(`${res.message}

Existing: ${existing}

Move this bill onto the same bilty anyway?`)) return { ok: false, message: 'Not moved', res };
    res = await moveBilty(invoiceId, linkId, { ...body, force: true });
  }
  return { ok: res.ok, message: res.message, res };
}

const MOVE_REASONS = ['bilty lost', 'bilty cancelled', 'bilty cancelled by party', 'goods sent on new bilty'];

// Find a bilty by GR (or see suggestions from the bill's pvt marks) and link it to the bill.
// With moveFrom (an active link) it moves the bill there instead: the old GR shows "bill cancelled".
export default function LinkBiltyModal({ invoice, userId, onClose, onLinked, moveFrom = null }) {
  const [reason, setReason] = useState(moveFrom ? 'bilty lost' : '');
  const [clearOld, setClearOld] = useState(false);
  const [gr, setGr] = useState('');
  const [rows, setRows] = useState([]);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [linking, setLinking] = useState(null);
  const [title, setTitle] = useState('Suggested bilties');

  // start with suggestions for this bill
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const r = await suggestBilties({ invoice_id: invoice.id });
      if (!alive) return;
      setRes(r.ok ? null : r);
      setRows(r.ok ? (r.data || []) : []);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [invoice.id]);

  const search = async (e) => {
    e?.preventDefault();
    if (!gr.trim()) return;
    setLoading(true);
    setTitle(`Bilties with GR ${gr.trim()}`);
    const r = await searchBiltyByGr(gr.trim());
    setRes(r.ok ? null : r);
    setRows(r.ok ? (r.data || []) : []);
    setLoading(false);
  };

  const link = async (b, key) => {
    if (moveFrom) {
      if (!reason.trim()) { alert('Enter a reason (e.g. bilty lost)'); return; }
      if ((b.station_bilty_id && b.station_bilty_id === moveFrom.station_bilty_id) || (b.bilty_id && b.bilty_id === moveFrom.bilty_id)) { alert('That is the same bilty'); return; }
      setLinking(key);
      const out = await moveWithConfirm(invoice.id, moveFrom.id || moveFrom.link_id, {
        ...biltyRef(b), challan_no: b.challan_no || null, moved_by: userId,
        reason: reason.trim(), clear_old_bilty_parties: clearOld
      });
      setLinking(null);
      if (out.ok) { onLinked?.(out.message); onClose(); }
      else if (out.message !== 'Not moved') alert(out.message);
      return;
    }
    setLinking(key);
    const out = await linkWithConfirm(invoice.id, {
      ...biltyRef(b), challan_no: b.challan_no || null, linked_by: userId,
      link_type: b.score != null ? 'SUGGESTED' : undefined
    });
    setLinking(null);
    if (out.ok) { onLinked?.(out.message); onClose(); }
    else if (out.message !== 'Not linked') alert(out.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <div>
            <h2 className="text-base font-bold text-black flex items-center gap-2">
              {moveFrom
                ? <><ArrowRightLeft className="h-4 w-4 text-orange-600" /> Move bill from GR {moveFrom.gr_no} to a new bilty</>
                : <><Link2 className="h-4 w-4 text-blue-600" /> Link bilty</>}
            </h2>
            <p className="text-xs text-black">
              <span className="font-mono">{invoice.invoice_no}</span> · {(invoice.seller_name || '').trim()} → {invoice.buyer_name} {invoice.pvt_marks && <>· marks <b>{invoice.pvt_marks}</b></>}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={search} className="flex gap-2 px-5 py-3 border-b bg-gray-50">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-black" />
            <input autoFocus value={gr} onChange={(e) => setGr(e.target.value)} placeholder="Find by GR number…"
              className="w-full border border-gray-200 rounded-lg pl-8 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
          </div>
          <button className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">Search</button>
        </form>

        {moveFrom && (
          <div className="px-5 py-3 border-b bg-orange-50 space-y-2 text-sm text-black">
            <p>
              Now on <b>GR {moveFrom.gr_no}</b>{moveFrom.challan_no && <> · challan {moveFrom.challan_no}</>}{moveFrom.station && <> · {moveFrom.station}</>}
              {moveFrom.linked_at && <> · attached {fmtDate(moveFrom.linked_at)}</>}.
              After the move, GR {moveFrom.gr_no} shows this bill as <b className="text-orange-700">cancelled</b> and the bill prints with the new GR.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Reason *</span>
              <input value={reason} onChange={(e) => setReason(e.target.value)} className="w-56 border border-orange-300 rounded-lg px-2 py-1 text-sm bg-white" />
              {MOVE_REASONS.map((r) => (
                <button type="button" key={r} onClick={() => setReason(r)}
                  className={`rounded-full border px-2 py-0.5 text-xs ${reason === r ? 'bg-orange-600 text-white border-orange-600' : 'bg-white border-orange-300'}`}>{r}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={clearOld} onChange={(e) => setClearOld(e.target.checked)} />
              Also clear the consignor / consignee this bill filled on old GR {moveFrom.gr_no} (default: keep as record)
            </label>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
          <ApiNotice res={res} />
          <p className="text-xs font-semibold text-black uppercase tracking-wide">{title}</p>
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-black py-6 text-center">No bilties found</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase text-black bg-gray-50">
                <tr><th className="px-2 py-2 text-left">GR</th><th className="px-2 py-2 text-left">Station</th><th className="px-2 py-2 text-left">Date</th>
                  <th className="px-2 py-2 text-left">Marks</th><th className="px-2 py-2 text-right">Pkg</th><th className="px-2 py-2 text-left">Consignor</th>
                  <th className="px-2 py-2 text-left">Challan</th><th className="px-2 py-2 text-left">Status</th><th /></tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((b, i) => {
                  const key = b.station_bilty_id || b.bilty_id || `${b.gr_no}-${i}`;
                  return (
                    <tr key={key} className="hover:bg-blue-50/40">
                      <td className="px-2 py-2 font-semibold">{b.gr_no}<span className="ml-1 text-[10px] text-black">{b.source === 'REGULAR' ? 'REG' : ''}</span></td>
                      <td className="px-2 py-2">{b.station || b.station_name || '-'}</td>
                      <td className="px-2 py-2 text-xs text-black">{fmtDate(b.date)}</td>
                      <td className="px-2 py-2">{b.pvt_marks || '-'}</td>
                      <td className="px-2 py-2 text-right">{b.packages ?? '-'}</td>
                      <td className="px-2 py-2 text-xs truncate max-w-[140px]">{b.consignor || '—'}</td>
                      <td className="px-2 py-2 text-xs">{b.challan_no || '—'}</td>
                      <td className="px-2 py-2">
                        {b.bill_status ? <BillStatusBadge status={b.bill_status} />
                          : b.already_billed ? <BillStatusBadge status="BILLED" /> : null}
                        {b.bill_cancelled && <span className="ml-1"><BillStatusBadge status="BILL_CANCELLED" /></span>}
                        {b.score != null && <span className="ml-1 text-[10px] text-blue-600 font-semibold">score {b.score}</span>}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button onClick={() => link(b, key)} disabled={!!linking}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50">
                          {linking === key ? <Loader2 className="h-3 w-3 animate-spin" /> : moveFrom ? <ArrowRightLeft className="h-3 w-3" /> : <Link2 className="h-3 w-3" />} {moveFrom ? 'Move here' : 'Link'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
