'use client';

import { useState } from 'react';
import { Trash2, X, Loader2, CheckCircle2, XCircle, MinusCircle } from 'lucide-react';
import { inr, formatDate } from './helpers';

const REASONS = ['Galat amount', 'Do baar entry', 'Galat party', 'Other'];

/**
 * Sticky bottom bar for selected khata entries + the delete confirm sheet.
 * rows: the selected statement rows. bulk: the object from useBulkDelete().
 * entryLabel(row) → plain-word entry name ("Bhada", "Paisa Diya", …)
 */
export default function BulkSelectBar({ rows, bulk, entryLabel = () => '', onClear }) {
  const [sheet, setSheet] = useState(null); // { loading } | dry-run response
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);

  if (!rows.length && !sheet) return null;

  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const openConfirm = async () => {
    setError(null);
    setSheet({ loading: true });
    try {
      setSheet(await bulk.preview(rows));
    } catch (err) {
      setSheet(null);
      setError(err.message || 'Preview failed');
    }
  };

  const confirm = async () => {
    const why = reason === 'Other' ? (other.trim() || 'Other') : reason;
    setRunning(true);
    setError(null);
    try {
      await bulk.run(rows, why);
      setSheet(null);
    } catch (err) {
      setError(err.message || 'Delete failed');
    } finally {
      setRunning(false);
    }
  };

  const results = sheet?.results || [];
  const willDelete = results.filter((r) => r.status === 'ok' || r.status === 'success').length;
  const rowById = Object.fromEntries(rows.map((r) => [r.voucher_id, r]));

  return (
    <>
      {rows.length > 0 && (
        <div className="sticky bottom-0 z-20 mt-3">
          <div className="bg-gray-900 text-white rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 flex-wrap">
            <p className="text-base font-bold">{rows.length} selected · ₹{inr(total)}</p>
            {error && <p className="text-sm text-red-300 font-semibold">{error}</p>}
            <div className="ml-auto flex items-center gap-2">
              <button onClick={onClear} className="px-4 py-2 rounded-xl border border-white/40 text-sm font-bold hover:bg-white/10">Clear</button>
              <button onClick={openConfirm} className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-base font-extrabold flex items-center gap-2">
                <Trash2 className="w-5 h-5" /> Delete {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
          <div className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[90vh] flex flex-col">
            <div className="bg-rose-600 text-white px-5 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl">
              <div>
                <h3 className="text-xl font-extrabold">Delete {rows.length} {rows.length === 1 ? 'entry' : 'entries'}? ₹{inr(total)}</h3>
                <p className="text-xs opacity-90">Entries cancel hongi — Day Book aur Audit Log mein dikhengi</p>
              </div>
              <button onClick={() => setSheet(null)} disabled={running} className="p-2 rounded-full hover:bg-white/20"><X className="w-6 h-6" /></button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {sheet.loading ? (
                <div className="py-8 text-center"><Loader2 className="w-7 h-7 mx-auto animate-spin text-rose-600" /><p className="text-sm mt-2">Check kar rahe hain…</p></div>
              ) : (
                <>
                  {sheet.fallback && (
                    <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">
                      Preview abhi available nahi hai — entries ek-ek karke delete hongi (payments pehle, bills baad mein).
                    </p>
                  )}
                  <ul className="divide-y divide-gray-100 border border-gray-200 rounded-xl">
                    {results.map((r) => {
                      const row = rowById[r.voucher_id] || r;
                      const ok = r.status === 'ok' || r.status === 'success';
                      const skip = r.status === 'skipped';
                      return (
                        <li key={r.voucher_id} className="px-3 py-2.5 flex items-start gap-2 text-sm">
                          {ok ? <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                            : skip ? <MinusCircle className="w-5 h-5 text-gray-500 flex-shrink-0" />
                              : <XCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <p className="font-bold">
                              {r.voucher_no || row.voucher_no} · {entryLabel(row)} · {formatDate(r.voucher_date || row.voucher_date)}
                            </p>
                            {!ok && r.message && (
                              <p className={`text-xs font-semibold ${skip ? 'text-gray-700' : 'text-rose-700'}`}>
                                {/payments against this bill/i.test(r.message) ? `Pehle iske payment delete karo — ${r.message}` : r.message}
                              </p>
                            )}
                          </div>
                          <p className="font-extrabold whitespace-nowrap">₹{inr(r.amount ?? row.amount)}</p>
                        </li>
                      );
                    })}
                  </ul>

                  <div>
                    <p className="text-sm font-bold mb-2">Kyun delete? <span className="font-normal text-gray-700">(reason)</span></p>
                    <div className="flex flex-wrap gap-2">
                      {REASONS.map((r) => (
                        <button key={r} type="button" onClick={() => setReason(r)}
                          className={`px-3 py-1.5 rounded-full text-sm font-bold border ${reason === r ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-300 hover:bg-gray-50'}`}>
                          {r}
                        </button>
                      ))}
                    </div>
                    {reason === 'Other' && (
                      <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Reason likho…"
                        className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
                    )}
                  </div>
                  {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
                </>
              )}
            </div>

            {!sheet.loading && (
              <div className="p-4 border-t border-gray-200 flex gap-3">
                <button onClick={() => setSheet(null)} disabled={running} className="flex-1 py-3 rounded-xl border border-gray-300 font-bold hover:bg-gray-50">Cancel</button>
                <button onClick={confirm} disabled={running || willDelete === 0}
                  className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold disabled:opacity-50 flex items-center justify-center gap-2">
                  {running && <Loader2 className="w-5 h-5 animate-spin" />}
                  Delete {willDelete}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
