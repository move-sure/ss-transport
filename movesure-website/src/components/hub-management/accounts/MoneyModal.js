'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Loader2, ArrowDownCircle, ArrowUpCircle, CheckCircle2 } from 'lucide-react';
import { inr, todayLocalDate, balanceText, TONE_TEXT, openBillsFor, friendlyError } from './helpers';
import PaymentModeField from './PaymentModeField';
import { rememberGalla, refreshCashLedgers } from './CashLedgerSelect';

/**
 * One simple money form: "Paisa Aaya" (we received) or "Paisa Diya" (we paid).
 * Staff answer only: how much, cash or bank, date, note.
 * The oldest open bill going the right way is settled automatically
 * (a "badlo" link lets an accountant pick another bill or none).
 *
 * kind: 'aaya' | 'diya'
 * onSubmit(payload) → { amount, payment_mode, bank_ledger_id?, bill_reference_id?, date, narration? }
 */
export default function MoneyModal({ isOpen, onClose, kind = 'aaya', partyName, balance, bills = [], branchId, initialAmount, initialNote, onSubmit }) {
  const aaya = kind === 'aaya';
  const direction = aaya ? 'receivable' : 'payable';
  const open = useMemo(() => openBillsFor(bills, direction), [bills, direction]);

  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  const [bankLedgerId, setBankLedgerId] = useState('');
  const [cashLedgerId, setCashLedgerId] = useState('');
  const [date, setDate] = useState(todayLocalDate());
  const [note, setNote] = useState('');
  const [billChoice, setBillChoice] = useState('auto'); // 'auto' | 'none' | bill id
  const [showBillPick, setShowBillPick] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setAmount(initialAmount ? String(initialAmount) : ''); setMode('cash'); setBankLedgerId(''); setCashLedgerId(''); setDate(todayLocalDate());
      setNote(initialNote || ''); setBillChoice('auto'); setShowBillPick(false); setError(null); setSaving(false);
    }
  }, [isOpen, initialAmount, initialNote]);

  const amt = Number(amount) || 0;

  // Which bill this payment settles (preview only, never asked)
  const settle = useMemo(() => {
    if (!amt) return null;
    if (billChoice === 'none') return { bill: null, advance: amt };
    const bill = billChoice === 'auto' ? open[0] : open.find((b) => b.id === billChoice);
    if (!bill) return { bill: null, advance: amt };
    const due = Number(bill.balance_amount) || 0;
    // Backend can't split yet: if the amount is bigger than the bill, save it all as advance.
    if (amt <= due) return { bill, part: amt < due, left: due - amt, advance: 0 };
    return { bill: null, advance: amt, tooBig: bill };
  }, [amt, billChoice, open]);

  if (!isOpen) return null;

  const bal = balanceText(balance?.balance_type, balance?.balance);
  // Quick amounts: full balance (only when it's on the side we're settling) and the oldest bill
  const quick = [];
  const balSideMatches = Number(balance?.balance) > 0 && (aaya ? balance?.balance_type === 'dr' : balance?.balance_type === 'cr');
  if (balSideMatches) quick.push({ label: 'Pura hisab', value: Number(balance.balance) });
  if (open[0] && (!quick[0] || Number(open[0].balance_amount) !== quick[0].value)) {
    quick.push({ label: open[0].reference_no || 'Purana bill', value: Number(open[0].balance_amount) });
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!amt || amt <= 0) { setError('Kitna? Amount daalo'); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = { amount: amt, payment_mode: mode, date: date || todayLocalDate() };
      if (mode === 'bank' && bankLedgerId) payload.bank_ledger_id = bankLedgerId;
      if (mode === 'cash' && cashLedgerId) { payload.cash_ledger_id = cashLedgerId; rememberGalla(cashLedgerId); }
      if (settle?.bill) payload.bill_reference_id = settle.bill.id;
      if (note.trim()) payload.narration = note.trim();
      await onSubmit(payload);
      if (payload.cash_ledger_id || mode === 'cash') refreshCashLedgers(branchId).catch(() => {});
    } catch (err) {
      setError(friendlyError(err.message));
      setSaving(false);
    }
  };

  const accent = aaya
    ? { head: 'bg-emerald-600', btn: 'bg-emerald-600 hover:bg-emerald-700', ring: 'focus:ring-emerald-500' }
    : { head: 'bg-rose-600', btn: 'bg-rose-600 hover:bg-rose-700', ring: 'focus:ring-rose-500' };
  const Icon = aaya ? ArrowDownCircle : ArrowUpCircle;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <div className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md max-h-[95vh] overflow-y-auto">
        <div className={`${accent.head} text-white px-5 py-4 flex items-center justify-between sticky top-0 rounded-t-3xl sm:rounded-t-2xl`}>
          <div className="flex items-center gap-3">
            <Icon className="w-7 h-7" />
            <div>
              <h3 className="text-xl font-extrabold">{aaya ? 'Paisa Aaya' : 'Paisa Diya'}</h3>
              <p className="text-xs opacity-90">{aaya ? 'money received' : 'money paid'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/20"><X className="w-6 h-6" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <div className="rounded-xl border border-gray-200 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide">{aaya ? 'Kisse aaya?' : 'Kisko diya?'}</p>
            <p className="text-lg font-bold">{partyName}</p>
            <p className={`text-sm font-bold ${TONE_TEXT[bal.tone]}`}>{bal.text} <span className="font-normal text-gray-700">({bal.sub})</span></p>
          </div>

          {error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm font-semibold rounded-xl px-4 py-3">{error}</div>}

          <div>
            <label className="block text-sm font-bold mb-1">Kitna? <span className="font-normal text-gray-700">(how much)</span></label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold">₹</span>
              <input type="number" inputMode="decimal" step="0.01" min="0" value={amount} autoFocus
                onChange={(e) => setAmount(e.target.value)}
                className={`w-full pl-10 pr-4 py-3 border-2 border-gray-300 rounded-xl text-3xl font-extrabold text-black focus:ring-2 ${accent.ring}`}
                placeholder="0" />
            </div>
            {quick.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {quick.map((q) => (
                  <button key={q.label} type="button" onClick={() => setAmount(String(q.value))}
                    className="px-3 py-1.5 rounded-full border border-gray-300 text-sm font-semibold hover:bg-gray-100">
                    {q.label}: ₹{inr(q.value)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Kaise? <span className="font-normal text-gray-700">(cash or bank)</span></label>
            <PaymentModeField branchId={branchId} mode={mode} onModeChange={setMode} bankLedgerId={bankLedgerId} onBankChange={setBankLedgerId}
              cashLedgerId={cashLedgerId} onCashChange={setCashLedgerId} amount={amt} outflow={!aaya} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-black" />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Note <span className="font-normal text-gray-700">(optional)</span></label>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Ramesh ke haath"
                className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-black" />
            </div>
          </div>

          {/* Settles preview — read-only, the system decides */}
          {amt > 0 && settle && (
            <div className="rounded-xl bg-gray-50 border border-gray-200 px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  {settle.bill ? (
                    <p className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Bill {settle.bill.reference_no}: ₹{inr(amt)} {settle.part ? `(₹${inr(settle.left)} baaki rahega)` : '(poora clear)'}
                    </p>
                  ) : (
                    <p className="font-semibold">Advance ₹{inr(settle.advance)} <span className="font-normal text-gray-700">(no bill settled)</span></p>
                  )}
                  {settle.tooBig && (
                    <p className="text-xs text-amber-800">Amount bill {settle.tooBig.reference_no} (₹{inr(settle.tooBig.balance_amount)}) se zyada hai, isliye advance mein jayega.</p>
                  )}
                </div>
                {open.length > 0 && (
                  <button type="button" onClick={() => setShowBillPick((v) => !v)} className="text-xs font-bold text-blue-700 underline whitespace-nowrap">badlo</button>
                )}
              </div>
              {showBillPick && (
                <select value={billChoice} onChange={(e) => setBillChoice(e.target.value)}
                  className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-black">
                  <option value="auto">Sabse purana bill (auto)</option>
                  {open.map((b) => <option key={b.id} value={b.id}>{b.reference_no} — ₹{inr(b.balance_amount)} baaki</option>)}
                  <option value="none">Kisi bill ka nahi (advance)</option>
                </select>
              )}
            </div>
          )}

          <button type="submit" disabled={saving}
            className={`w-full py-4 rounded-xl text-white text-lg font-extrabold shadow ${accent.btn} disabled:opacity-60 flex items-center justify-center gap-2`}>
            {saving && <Loader2 className="w-5 h-5 animate-spin" />}
            {saving ? 'Saving…' : `SAVE${amt ? ` ₹${inr(amt)}` : ''}`}
          </button>
        </form>
      </div>
    </div>
  );
}
