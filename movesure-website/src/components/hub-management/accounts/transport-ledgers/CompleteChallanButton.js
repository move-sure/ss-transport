'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, X, RotateCcw } from 'lucide-react';
import { hubApi } from '../api';
import { HUB_STATUS } from './shared';
import { customAlert } from '@/components/common/alert-system';

/**
 * Complete challan (POST /hub/challans/{no}/complete) with the open-items confirm sheet,
 * plus the green "Challan clear" banner with Reopen once completed.
 * onPending(grNos) → parent highlights the pending rows (400 response).
 */
export default function CompleteChallanButton({ challanNo, counts, completion, userId, canReopen, onDone, onPending }) {
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);     // { open_items }
  const [remark, setRemark] = useState('');
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState('');
  const pending = Number(counts?.pending) || 0;

  const complete = async (confirm = false) => {
    setBusy(true);
    try {
      const res = await hubApi.complete(challanNo, { updated_by: userId, remark: remark.trim() || undefined, confirm_open_items: confirm });
      customAlert(res.message || `Challan ${challanNo} completed`, 'success');
      setSheet(null); setRemark('');
      onDone?.();
    } catch (err) {
      const j = err.json || {};
      if (err.status === 400 && j.pending_gr_nos) { customAlert(err.message, 'warning'); onPending?.(j.pending_gr_nos); }
      else if (err.status === 409 && j.open_items) setSheet({ open_items: j.open_items });
      else customAlert(err.message || 'Complete nahi hua', 'error');
    } finally {
      setBusy(false);
    }
  };

  const reopen = async () => {
    setBusy(true);
    try {
      await hubApi.reopen(challanNo, { updated_by: userId, reason: reason.trim() || undefined });
      customAlert('Challan reopened', 'success');
      setReopenOpen(false); setReason('');
      onDone?.();
    } catch (err) {
      customAlert(err.message || 'Reopen nahi hua', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (completion?.is_completed) {
    return (
      <>
        <div className="flex items-center gap-3 rounded-2xl bg-emerald-600 text-white px-4 py-3 shadow">
          <CheckCircle2 className="w-6 h-6" />
          <div>
            <p className="font-extrabold">✓ Challan clear</p>
            <p className="text-xs opacity-90">
              completed{completion.completed_by_name ? ` by ${completion.completed_by_name}` : ''}{completion.completed_at ? ` · ${new Date(completion.completed_at).toLocaleString('en-IN')}` : ''}
            </p>
          </div>
          {canReopen && (
            <button onClick={() => setReopenOpen(true)} className="ml-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-bold">
              <RotateCcw className="w-3.5 h-3.5" /> Reopen
            </button>
          )}
        </div>
        {reopenOpen && (
          <Sheet title={`Challan ${challanNo} reopen karein?`} onClose={() => setReopenOpen(false)}>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm text-black" />
            <div className="mt-4 flex gap-3">
              <button onClick={() => setReopenOpen(false)} className="flex-1 py-3 rounded-xl border border-gray-300 font-bold">Cancel</button>
              <button onClick={reopen} disabled={busy} className="flex-1 py-3 rounded-xl bg-gray-900 text-white font-extrabold disabled:opacity-50">{busy ? 'Reopening…' : 'Reopen'}</button>
            </div>
          </Sheet>
        )}
      </>
    );
  }

  const openCounts = (sheet?.open_items || []).reduce((m, i) => { m[i.status] = (m[i.status] || 0) + 1; return m; }, {});

  return (
    <>
      <button onClick={() => complete(false)} disabled={busy || pending > 0}
        title={pending > 0 ? `${pending} bilties pending` : 'Challan complete karo'}
        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold shadow disabled:bg-gray-300 disabled:text-gray-700 disabled:shadow-none">
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
        {pending > 0 ? `Complete (${pending} pending)` : 'COMPLETE CHALLAN'}
      </button>

      {sheet && (
        <Sheet title="Challan complete karein?" onClose={() => setSheet(null)}>
          <p className="text-sm">
            {Object.entries(openCounts).map(([k, v]) => `${v} ${HUB_STATUS[k]?.label || k}`).join(' · ')}.
            <br />Ye <b>Godown list</b> mein rahenge jab tak aage na bheje.
          </p>
          <ul className="mt-2 max-h-40 overflow-y-auto text-xs border border-gray-200 rounded-lg divide-y">
            {sheet.open_items.map((i) => (
              <li key={i.gr_no} className="px-3 py-1.5 flex justify-between"><b>{i.gr_no}</b><span>{HUB_STATUS[i.status]?.label || i.status}</span></li>
            ))}
          </ul>
          <input value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Remark (optional)"
            className="mt-3 w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm text-black" />
          <div className="mt-4 flex gap-3">
            <button onClick={() => setSheet(null)} className="flex-1 py-3 rounded-xl border border-gray-300 font-bold">Cancel</button>
            <button onClick={() => complete(true)} disabled={busy} className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-50">
              {busy ? 'Completing…' : 'Complete'}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Sheet({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <div className="bg-white text-black rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md p-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xl font-extrabold">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
