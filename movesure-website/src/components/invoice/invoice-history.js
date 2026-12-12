'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { History, Link2, Loader2, FileText, Hourglass, Scissors, Ban, Truck, ArrowRightLeft, ArrowRight } from 'lucide-react';
import { useAuth } from '../../app/utils/auth';
import { getHistory, unlinkBilty, fmtDateTime } from './bilty-link-api';
import { ApiNotice, AdvanceBadge } from './bill-badges';
import LinkBiltyModal from './link-bilty-modal';

const EVENT = {
  CREATED:         { icon: FileText,  cls: 'bg-blue-100 text-blue-600',     label: 'Created' },
  CREATED_ADVANCE: { icon: Hourglass, cls: 'bg-purple-100 text-purple-600', label: 'Created as advance bill' },
  LINKED:          { icon: Link2,     cls: 'bg-green-100 text-green-600',   label: 'Linked to bilty' },
  MOVED:           { icon: ArrowRightLeft, cls: 'bg-orange-100 text-orange-700', label: 'Moved to new bilty (bill cancelled on old GR)' },
  UNLINKED:        { icon: Scissors,  cls: 'bg-orange-100 text-orange-600', label: 'Unlinked' },
  CANCELLED:       { icon: Ban,       cls: 'bg-red-100 text-red-600',       label: 'Cancelled' },
};

// Bilties this bill is on (link / unlink) + timeline of what happened to it
export default function InvoiceHistory({ invoice, onChanged }) {
  const { user } = useAuth();
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showLink, setShowLink] = useState(false);
  const [moveFrom, setMoveFrom] = useState(null);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setRes(await getHistory(invoice.id));
    setLoading(false);
  }, [invoice.id]);

  useEffect(() => { load(); }, [load]);

  const data = res?.ok ? res.data : null;
  const links = data?.active_links || invoice.bilty_links || [];
  const timeline = [...(data?.timeline || [])].reverse(); // newest first
  // earlier bilties this bill was moved off (link_status MOVED), newest first
  const moved = [...(data?.moved_links || (data?.all_links || []).filter((l) => l.link_status === 'MOVED'))]
    .sort((a, b) => String(b.unlinked_at || '').localeCompare(String(a.unlinked_at || '')));
  const grOfLink = (id) => (data?.all_links || []).find((l) => l.id === id)?.gr_no;
  const isAdvance = data?.invoice?.is_advance ?? invoice.is_advance;
  const cancelled = invoice.status === 'CANCELLED';

  const unlink = async (l) => {
    const reason = window.prompt(`Unlink bilty ${l.gr_no} from ${invoice.invoice_no}?\n\nReason:`, 'wrong bilty');
    if (reason === null) return;
    const r = await unlinkBilty(invoice.id, l.id || l.link_id, { by: user?.id, reason });
    setMsg(r.ok ? (r.message || 'Unlinked') : r.message);
    load();
    if (r.ok) onChanged?.(); // invoice GR / challan changed
  };

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/30 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2.5 px-5 py-3 border-b border-indigo-100 bg-white/60">
        <span className="p-1.5 rounded-lg bg-indigo-100 text-indigo-600"><Truck className="h-4 w-4" /></span>
        <h3 className="text-sm font-bold text-black">Bilty &amp; history</h3>
        {isAdvance && <AdvanceBadge />}
        {!cancelled && (
          <button onClick={() => setShowLink(true)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
            <Link2 className="h-3.5 w-3.5" /> {links.length ? 'Link another bilty' : 'Link bilty'}
          </button>
        )}
      </div>

      <div className="px-5 py-4 space-y-4">
        <ApiNotice res={res} onRetry={load} />
        {msg && <p className="text-xs text-black bg-white border border-gray-200 rounded-lg px-3 py-2">{msg}</p>}

        {/* Current bilties */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-black">On bilty:</span>
          {links.length === 0 ? (
            <span className="text-xs font-semibold text-red-600">Not linked to any bilty</span>
          ) : links.map((l) => (
            <span key={l.id || l.link_id} className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white pl-2.5 pr-1 py-0.5 text-xs">
              <b className="font-mono">{l.gr_no}</b>
              {l.station && <span className="text-black">{l.station}</span>}
              {l.challan_no && <Link href={`/invoice/challan/${encodeURIComponent(l.challan_no)}`} className="text-blue-600 hover:underline">ch {l.challan_no}</Link>}
              {l.link_type && <span className="text-[10px] text-black">{l.link_type}</span>}
              {l.linked_at && <span className="text-[10px] text-black">· attached {fmtDateTime(l.linked_at)}</span>}
              {l.moved_from_link_id && grOfLink(l.moved_from_link_id) && <span className="text-[10px] text-orange-700">· moved from {grOfLink(l.moved_from_link_id)}</span>}
              {!cancelled && (
                <button onClick={() => setMoveFrom(l)} title="Bilty lost / cancelled: move this bill to a new GR"
                  className="inline-flex items-center gap-0.5 rounded-full px-1.5 text-[10px] font-semibold text-orange-700 hover:bg-orange-100">
                  <ArrowRightLeft className="h-3 w-3" /> Move
                </button>
              )}
              {!cancelled && <button onClick={() => unlink(l)} title="Unlink" className="rounded-full px-1 text-black hover:bg-red-100 hover:text-red-600">✕</button>}
            </span>
          ))}
        </div>

        {/* Earlier bilties (moved off: bill cancelled there) */}
        {moved.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-black mb-1.5">Earlier bilties (bill cancelled there):</p>
            <div className="space-y-1.5">
              {moved.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs text-black">
                  <Ban className="h-3.5 w-3.5 text-orange-600" />
                  <b className="font-mono line-through decoration-orange-600 decoration-2">GR {l.gr_no}</b>
                  {l.challan_no && <Link href={`/invoice/challan/${encodeURIComponent(l.challan_no)}`} className="text-blue-700 hover:underline">ch {l.challan_no}</Link>}
                  {l.station && <span>{l.station}</span>}
                  {l.linked_at && <span>· attached {fmtDateTime(l.linked_at)}</span>}
                  {l.unlinked_at && <span>· moved {fmtDateTime(l.unlinked_at)}</span>}
                  {l.moved_to_link_id && grOfLink(l.moved_to_link_id) && (
                    <span className="inline-flex items-center gap-1"><ArrowRight className="h-3 w-3" /> GR <b>{grOfLink(l.moved_to_link_id)}</b></span>
                  )}
                  {l.unlink_reason && <span className="italic">· {l.unlink_reason}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Timeline */}
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-black mb-2"><History className="h-3.5 w-3.5" /> History</p>
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
          ) : timeline.length === 0 ? (
            <p className="text-xs text-black">No history yet</p>
          ) : (
            <ol className="relative border-l border-gray-200 ml-2 space-y-3">
              {timeline.map((e, i) => {
                const m = EVENT[e.event] || EVENT.CREATED;
                const Icon = m.icon;
                return (
                  <li key={`${e.at}-${i}`} className="ml-5">
                    <span className={`absolute -left-3 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white ${m.cls}`}><Icon className="h-3 w-3" /></span>
                    <p className="text-sm font-semibold text-black">{m.label}
                      <span className="ml-2 text-xs font-normal text-black">{fmtDateTime(e.at)}{e.by ? ` · ${e.by}` : ''}</span>
                    </p>
                    {e.detail && <p className="text-xs text-black">{e.detail}</p>}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      {moveFrom && (
        <LinkBiltyModal invoice={invoice} userId={user?.id} moveFrom={moveFrom}
          onClose={() => setMoveFrom(null)} onLinked={(m) => { setMsg(m || 'Moved'); load(); onChanged?.(); }} />
      )}
      {showLink && (
        <LinkBiltyModal invoice={invoice} userId={user?.id} onClose={() => setShowLink(false)} onLinked={(m) => { setMsg(m || 'Linked'); load(); onChanged?.(); }} />
      )}
    </div>
  );
}
