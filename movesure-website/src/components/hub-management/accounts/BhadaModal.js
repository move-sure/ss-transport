'use client';

import { useState, useEffect } from 'react';
import { X, Loader2, Truck, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import ChallanPicker, { challanWarning, challanOtherInfo, getChallan } from './ChallanPicker';
import { inr, todayLocalDate, friendlyError } from './helpers';

/**
 * "Bhada jodo" — add a trip's bhada for a driver.
 * Pick the challan from the list → truck no + driver are filled from it.
 * Notes: Kanta parchi weight, SS Transport ka weight, Other weight, Other notes —
 * joined into the narration (and sent as metadata) so they show in the khata.
 * onSubmit(payload) → { challan_no, truck_number?, amount, date, narration?, metadata? }
 */
/**
 * Edit mode: pass `initial` ({ challan_no, truck_number, amount, date, kanta, ss, other, toll, tax, note, voucher_no })
 * and optionally `onDelete()` — the same form opens pre-filled.
 */
export default function BhadaModal({ isOpen, onClose, driverName, ledgerId, onSubmit, initial = null, onDelete, initialChallan = '' }) {
  const isEdit = !!initial;
  const [deleting, setDeleting] = useState(false);
  const [challanNo, setChallanNo] = useState('');
  const [truckNo, setTruckNo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayLocalDate());
  const [note, setNote] = useState('');
  const [kantaWt, setKantaWt] = useState('');
  const [ssWt, setSsWt] = useState('');
  const [otherWt, setOtherWt] = useState('');
  const [toll, setToll] = useState('');
  const [salesTax, setSalesTax] = useState('');
  const [diesel, setDiesel] = useState('');
  const [picked, setPicked] = useState(null); // challan object from ChallanPicker
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      const v = (x) => (x ? String(x) : '');
      const i = initial || {};
      setChallanNo(i.challan_no || ''); setTruckNo(i.truck_number || ''); setAmount(v(i.amount)); setDate(i.date || todayLocalDate());
      setNote(i.note || ''); setKantaWt(v(i.kanta)); setSsWt(v(i.ss)); setOtherWt(v(i.other)); setToll(v(i.toll)); setSalesTax(v(i.tax)); setDiesel(v(i.diesel));
      setPicked(null); setError(null); setSaving(false); setDeleting(false);
      // opened from Challan Hisab: challan already chosen
      if (!initial && initialChallan) {
        setChallanNo(initialChallan);
        getChallan(initialChallan, null, ledgerId).then((c) => {
          if (!c) return;
          setPicked(c);
          if (c.truck_number) setTruckNo(c.truck_number);
          if (c.total_weight) setSsWt(String(c.total_weight));
        }).catch(() => {});
      }
    }
  }, [isOpen, initial, initialChallan, ledgerId]);

  if (!isOpen) return null;

  const amt = Number(amount) || 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!challanNo.trim()) { setError('Challan no daalo'); return; }
    if (!amt || amt <= 0) { setError('Bhada kitna? Amount daalo'); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = { challan_no: challanNo.trim(), amount: amt, date: date || todayLocalDate() };
      if (truckNo.trim()) payload.truck_number = truckNo.trim();
      const kg = (v) => `${Number(v).toLocaleString('en-IN')} kg`;
      const parts = [
        kantaWt && `Kanta parchi weight = ${kg(kantaWt)}`,
        ssWt && `SS Transport ka weight = ${kg(ssWt)}`,
        otherWt && `Other weight = ${kg(otherWt)}`,
        toll && `Toll = Rs.${Number(toll).toLocaleString('en-IN')}`,
        salesTax && `Sales tax = Rs.${Number(salesTax).toLocaleString('en-IN')}`,
        diesel && `Advance diesel = Rs.${Number(diesel).toLocaleString('en-IN')}`,
        note.trim() && `Note: ${note.trim()}`,
      ].filter(Boolean);
      if (parts.length) payload.narration = `Truck Bhada - Challan ${challanNo.trim()} | ${parts.join(' | ')}`;
      else if (isEdit) payload.narration = `Truck Bhada - Challan ${challanNo.trim()}`; // old notes removed
      const meta = {};
      if (kantaWt) meta.kanta_parchi_weight = Number(kantaWt);
      if (ssWt) meta.ss_transport_weight = Number(ssWt);
      if (otherWt) meta.other_weight = Number(otherWt);
      if (toll) meta.toll = Number(toll);
      if (salesTax) meta.sales_tax = Number(salesTax);
      if (diesel) meta.advance_diesel = Number(diesel);
      if (note.trim()) meta.other_notes = note.trim();
      if (Object.keys(meta).length || isEdit) payload.metadata = meta;
      await onSubmit(payload);
    } catch (err) {
      setError(friendlyError(err.message));
      setSaving(false);
    }
  };

  const inputCls = 'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-black bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
  const diff = kantaWt && ssWt ? Number(kantaWt) - Number(ssWt) : null;
  const WEIGHTS = [
    { label: 'Kanta parchi weight', hint: 'dharam kanta slip', value: kantaWt, set: setKantaWt },
    { label: 'SS Transport ka weight', hint: 'challan / bilty total', value: ssWt, set: setSsWt },
    { label: 'Other weight', hint: 'koi aur', value: otherWt, set: setOtherWt },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <form onSubmit={handleSubmit}
        className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-5xl max-h-[96vh] flex flex-col">
        {/* header */}
        <div className="bg-gradient-to-r from-blue-700 to-blue-500 text-white px-6 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center"><Truck className="w-6 h-6" /></div>
            <div>
              <h3 className="text-2xl font-extrabold leading-tight flex items-center gap-2">
                {isEdit ? <><Pencil className="w-5 h-5" /> Bhada badlo</> : 'Bhada jodo'}
              </h3>
              <p className="text-sm opacity-90">{isEdit ? `edit entry${initial?.voucher_no ? ` ${initial.voucher_no}` : ''}` : 'add trip bhada'} · <b>{driverName}</b></p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/20"><X className="w-6 h-6" /></button>
        </div>

        {/* body: 2 columns on desktop, no scroll needed */}
        <div className="flex-1 overflow-y-auto lg:overflow-visible p-5 sm:p-6">
          {error && <div className="mb-4 bg-red-50 border border-red-300 text-red-800 text-sm font-semibold rounded-xl px-4 py-3">{error}</div>}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* LEFT: trip */}
            <div className="space-y-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">1 · Trip</p>

              <div>
                <label className="block text-sm font-bold mb-1">Challan</label>
                <ChallanPicker
                  value={challanNo}
                  mode="bhada"
                  ledgerId={ledgerId}
                  autoFocus
                  onSelect={(c) => { setChallanNo(c.challan_no); if (c.truck_number) setTruckNo(c.truck_number); if (c.total_weight && !ssWt) setSsWt(String(c.total_weight)); setPicked(c); }}
                  onClear={() => { setChallanNo(''); setPicked(null); }}
                />
                {picked && !picked._notFound && (
                  <p className="text-xs mt-1.5 flex items-center gap-1 text-emerald-800 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {[picked.driver_name && `Driver: ${picked.driver_name}`, picked.total_bilty_count != null && `${picked.total_bilty_count} bilties`, (picked.dispatch_date || picked.date) && String(picked.dispatch_date || picked.date).slice(0, 10)].filter(Boolean).join(' · ') || `Challan ${picked.challan_no}`}
                  </p>
                )}
                {!isEdit && challanWarning(picked, 'bhada') && (
                  <p className="text-xs mt-1 font-bold text-amber-800">⚠ {challanWarning(picked, 'bhada')} — dobara jodna hai to save kar sakte ho</p>
                )}
                {challanOtherInfo(picked, 'bhada').map((o) => <p key={o} className="text-xs mt-0.5 text-gray-600">ℹ {o}</p>)}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold mb-1">Truck No <span className="font-normal text-gray-700 text-xs">(auto)</span></label>
                  <input value={truckNo} onChange={(e) => setTruckNo(e.target.value.toUpperCase())} className={`${inputCls} font-semibold`} placeholder="UP78 XX 1234" />
                </div>
                <div>
                  <label className="block text-sm font-bold mb-1">Date</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold mb-1">Bhada kitna? <span className="font-normal text-gray-700">(amount)</span></label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-3xl font-bold text-blue-700">₹</span>
                  <input type="number" inputMode="decimal" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)}
                    className="w-full pl-12 pr-4 py-4 border-2 border-blue-300 rounded-2xl text-4xl font-extrabold text-black focus:ring-2 focus:ring-blue-500 focus:border-blue-500" placeholder="0" />
                </div>
              </div>
            </div>

            {/* RIGHT: notes */}
            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">2 · Notes</p>
                <span className="text-xs font-semibold text-gray-700">sab optional</span>
              </div>

              {WEIGHTS.map((f) => (
                <div key={f.label} className="grid grid-cols-[1fr_150px] items-center gap-3">
                  <label className="text-sm font-bold leading-tight">
                    {f.label} =
                    <span className="block text-xs font-normal text-gray-700">{f.hint}</span>
                  </label>
                  <div className="relative">
                    <input type="number" inputMode="decimal" step="0.01" min="0" value={f.value} onChange={(e) => f.set(e.target.value)}
                      className={`${inputCls} pr-10 text-right font-bold`} placeholder="0" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold">kg</span>
                  </div>
                </div>
              ))}

              <div className={`rounded-xl px-3 py-2 text-sm font-bold flex items-center justify-between border ${
                diff == null ? 'bg-white border-gray-200 text-gray-700' : diff > 0 ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
                <span>Fark (kanta − SS)</span>
                <span>{diff == null ? '—' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-IN')} kg`}</span>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                {[
                  { label: 'Toll', value: toll, set: setToll },
                  { label: 'Sales tax', value: salesTax, set: setSalesTax },
                  { label: 'Advance diesel', value: diesel, set: setDiesel },
                ].map((f) => (
                  <div key={f.label}>
                    <label className="block text-sm font-bold mb-1">{f.label} =</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold">₹</span>
                      <input type="number" inputMode="decimal" step="0.01" min="0" value={f.value} onChange={(e) => f.set(e.target.value)}
                        className={`${inputCls} pl-7 text-right font-bold`} placeholder="0" />
                    </div>
                  </div>
                ))}
              </div>
              {(Number(toll) > 0 || Number(salesTax) > 0 || Number(diesel) > 0) && (
                <p className="text-xs font-semibold text-gray-800">
                  Note only — bhada amount nahi badalta.
                  {(Number(toll) > 0 || Number(salesTax) > 0) && <> Bhada + toll + sales tax = <b>₹{inr(amt + (Number(toll) || 0) + (Number(salesTax) || 0))}</b>.</>}
                  {Number(diesel) > 0 && <> Advance diesel ₹{inr(diesel)} diya → bhada mein se baaki <b>₹{inr(amt - Number(diesel))}</b>.</>}
                </p>
              )}

              <div>
                <label className="block text-sm font-bold mb-1">Other notes</label>
                <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="e.g. Lucknow trip, toll extra" />
              </div>
            </div>
          </div>
        </div>

        {/* footer: summary + save always visible */}
        <div className="flex-shrink-0 border-t border-gray-200 px-5 sm:px-6 py-4 flex items-center gap-4 flex-wrap bg-white rounded-b-2xl">
          {isEdit && onDelete && (
            <button type="button" disabled={deleting || saving}
              onClick={async () => {
                if (!window.confirm('Ye bhada entry delete karein? (Day Book mein cancelled dikhegi)')) return;
                setDeleting(true); setError(null);
                try { await onDelete(); } catch (err) { setError(friendlyError(err.message)); setDeleting(false); }
              }}
              className="px-4 py-3 rounded-xl border-2 border-rose-300 text-rose-700 font-bold hover:bg-rose-50 flex items-center gap-2 disabled:opacity-50">
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete
            </button>
          )}
          <p className="text-sm flex-1 min-w-[220px]">
            {isEdit
              ? <>Pehle ₹{inr(initial?.amount)} tha → ab <b className="text-rose-700 text-base">₹{inr(amt)}</b>. Balance apne aap theek ho jayega.</>
              : <>Save karne par <b>{driverName}</b> ka <b className="text-rose-700 text-base">Dena hai ₹{inr(amt)}</b> badh jayega.</>}
          </p>
          <button type="button" onClick={onClose} className="px-5 py-3 rounded-xl border border-gray-300 font-bold hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving}
            className="px-8 py-3 rounded-xl text-white text-lg font-extrabold shadow bg-blue-600 hover:bg-blue-700 disabled:opacity-60 flex items-center justify-center gap-2 min-w-[200px]">
            {saving && <Loader2 className="w-5 h-5 animate-spin" />}
            {saving ? 'Saving…' : `${isEdit ? 'UPDATE' : 'SAVE'} BHADA${amt ? ` ₹${inr(amt)}` : ''}`}
          </button>
        </div>
      </form>
    </div>
  );
}
