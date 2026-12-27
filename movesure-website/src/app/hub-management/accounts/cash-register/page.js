'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/app/utils/auth';
import { Loader2, AlertCircle, Wallet, Plus } from 'lucide-react';
import { cashManagerApi } from '@/components/hub-management/accounts/api';
import { formatINR, formatDate } from '@/components/hub-management/accounts/helpers';
import { customAlert } from '@/components/common/alert-system';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import CashExpenseModal from '@/components/hub-management/accounts/CashExpenseModal';
import { useCashLedgers, refreshCashLedgers, gallaShort } from '@/components/hub-management/accounts/CashLedgerSelect';

function formatTime(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export default function CashManagerPage() {
  const { user } = useAuth();
  const { branchId, isAllBranches } = useBranch();
  // A day's cash-box balance only makes sense for one physical branch — if
  // "All Branches" is selected elsewhere, fall back to the user's own branch.
  const effectiveBranchId = isAllBranches ? user?.branch_id : branchId;

  const [mounted, setMounted] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showExpense, setShowExpense] = useState(false);
  const { list: gallas } = useCashLedgers(effectiveBranchId);
  const [gallaId, setGallaId] = useState('');
  useEffect(() => { if (!gallaId && gallas.length) setGallaId((gallas.find((g) => g.is_default) || gallas[0]).id); }, [gallas, gallaId]);
  const galla = gallas.find((g) => g.id === gallaId);

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    if (!effectiveBranchId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await cashManagerApi.get({
        branch_id: effectiveBranchId,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        cash_ledger_id: gallaId || undefined,
      });
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load cash manager');
    } finally {
      setLoading(false);
    }
  }, [effectiveBranchId, fromDate, toDate, gallaId]);

  useEffect(() => { if (mounted) load(); }, [mounted, load]);

  if (!mounted || !user || (loading && !data)) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>;
  }

  return (
    <div className="px-4 sm:px-6 py-6 max-w-5xl mx-auto text-black">
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-br from-amber-500 to-orange-600 p-2.5 rounded-xl shadow-md">
            <Wallet className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-black">Cash Manager (Galla)</h1>
            <p className="text-sm text-black">Har galla (cash box) ka din-ba-din hisab</p>
          </div>
        </div>
        <button
          onClick={() => setShowExpense(true)}
          title={galla ? `Cash expense — ${galla.label || galla.name}` : 'Cash expense'}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700 shadow-sm"
        >
          <Plus className="h-4 w-4" /> Cash Expense{galla ? ` (${gallaShort(galla)})` : ''}
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}

      {/* galla cards: every cash box side by side, click to switch */}
      {gallas.length > 0 && (
        <div className={`grid gap-3 mb-5 ${gallas.length > 1 ? 'sm:grid-cols-2' : ''}`}>
          {gallas.map((g) => {
            const active = g.id === gallaId;
            const bal = (g.balance_type === 'cr' ? -1 : 1) * (Number(g.balance) || 0);
            return (
              <button key={g.id} onClick={() => setGallaId(g.id)}
                className={`text-left rounded-2xl border-2 p-4 transition ${active ? 'border-amber-500 bg-amber-50 shadow-md' : 'border-gray-200 bg-white hover:border-amber-300'}`}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold uppercase tracking-wide">{g.branch_name || ''}{g.is_default ? ' · aapki branch' : ''}</p>
                  {active && <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold">DIKH RAHA HAI</span>}
                </div>
                <p className="text-base font-extrabold mt-0.5">{g.name}</p>
                <p className={`text-2xl font-extrabold ${bal >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>₹{formatINR(bal)}</p>
                <p className="text-[11px]">galla mein · {gallaShort(g)}</p>
              </button>
            );
          })}
        </div>
      )}

      {loading && <div className="py-4 text-center"><Loader2 className="w-5 h-5 mx-auto animate-spin text-amber-600" /></div>}

      {data && (
        <>
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mb-6">
            <p className="text-xs font-semibold text-black uppercase tracking-wide mb-1">Cash in hand{galla ? ` — ${galla.label || galla.name}` : ''}</p>
            <p className="text-3xl font-bold text-emerald-700">₹{formatINR(data.current_balance)}</p>
          </div>

          <div className="flex items-center gap-3 mb-4 flex-wrap">
            <label className="text-sm text-black">From</label>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-emerald-500" />
            <label className="text-sm text-black">To</label>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-emerald-500" />
          </div>

          {!data.days?.length && (
            <div className="py-16 text-center text-black text-sm bg-white rounded-2xl border border-gray-100">No entries in this range</div>
          )}

          <div className="space-y-4">
            {(data.days || []).map((day) => (
              <div key={day.date} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-100">
                  <span className="text-sm font-semibold text-black">{formatDate(day.date)}</span>
                  <div className="flex gap-4 text-xs text-black">
                    <span>Opening: ₹{formatINR(day.opening_balance)}</span>
                    <span className="text-emerald-700 font-semibold">In: ₹{formatINR(day.total_in)}</span>
                    <span className="text-rose-700 font-semibold">Out: ₹{formatINR(day.total_out)}</span>
                    <span>Closing: ₹{formatINR(day.closing_balance)}</span>
                  </div>
                </div>
                <div className="divide-y divide-gray-50">
                  {day.entries.map((e, i) => (
                    <div key={e.voucher_id || i} className="flex items-center justify-between px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-black">{e.narration || '-'}</p>
                        <p className="text-xs text-black">{formatTime(e.time)} · {e.voucher_no}</p>
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-bold ${e.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {e.direction === 'in' ? '+' : '-'}₹{formatINR(e.amount)}
                        </p>
                        <p className="text-xs text-black">₹{formatINR(e.running_balance)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <CashExpenseModal
        isOpen={showExpense}
        onClose={() => setShowExpense(false)}
        branchId={effectiveBranchId}
        userId={user.id}
        cashLedgerId={gallaId}
        onSuccess={() => { setShowExpense(false); customAlert('Expense added', 'success'); refreshCashLedgers(effectiveBranchId).catch(() => {}); load(); }}
      />
    </div>
  );
}
