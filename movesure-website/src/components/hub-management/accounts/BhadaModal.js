'use client';

import { useState, useEffect } from 'react';
import { X, Loader2, Truck, CheckCircle2, AlertTriangle } from 'lucide-react';
import supabase from '@/app/utils/supabase';
import { inr, todayLocalDate, friendlyError } from './helpers';

/**
 * "Bhada jodo" — add a trip's bhada for a driver.
 * Type the challan no → truck no + driver are filled from the challan.
 * onSubmit(payload) → { challan_no, truck_number?, amount, date, narration? }
 */
export default function BhadaModal({ isOpen, onClose, driverName, onSubmit }) {
  const [challanNo, setChallanNo] = useState('');
  const [truckNo, setTruckNo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayLocalDate());
  const [note, setNote] = useState('');
  const [lookup, setLookup] = useState(null); // { loading } | { found, driver, date } | { notFound }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setChallanNo(''); setTruckNo(''); setAmount(''); setDate(todayLocalDate());
      setNote(''); setLookup(null); setError(null); setSaving(false);
    }
  }, [isOpen]);

  // Look the challan up (debounced) and fill the truck number
  useEffect(() => {
    const no = challanNo.trim();
    if (!isOpen || no.length < 2) { setLookup(null); return; }
    let cancelled = false;
    setLookup({ loading: true });
    const t = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from('challan_details')
          .select('challan_no, date, truck:trucks(truck_number), driver:staff!challan_details_driver_id_fkey(name, mobile_number)')
          .eq('challan_no', no)
          .maybeSingle();
        if (cancelled) return;
        if (!data) { setLookup({ notFound: true }); return; }
        setLookup({ found: true, driver: data.driver?.name, date: data.date });
        if (data.truck?.truck_number) setTruckNo(data.truck.truck_number);
      } catch (_) {
        if (!cancelled) setLookup(null);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [challanNo, isOpen]);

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
      if (note.trim()) payload.narration = note.trim();
      await onSubmit(payload);
    } catch (err) {
      setError(friendlyError(err.message));
      setSaving(false);
    }
  };

  const inputCls = 'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-black focus:ring-2 focus:ring-blue-500';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <div className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md max-h-[95vh] overflow-y-auto">
        <div className="bg-blue-600 text-white px-5 py-4 flex items-center justify-between sticky top-0 rounded-t-3xl sm:rounded-t-2xl">
          <div className="flex items-center gap-3">
            <Truck className="w-7 h-7" />
            <div>
              <h3 className="text-xl font-extrabold">Bhada jodo</h3>
              <p className="text-xs opacity-90">add trip bhada · {driverName}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/20"><X className="w-6 h-6" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm font-semibold rounded-xl px-4 py-3">{error}</div>}

          <div>
            <label className="block text-sm font-bold mb-1">Challan No</label>
            <input value={challanNo} onChange={(e) => setChallanNo(e.target.value)} className={`${inputCls} text-lg font-bold`} placeholder="e.g. 0350" autoFocus />
            {lookup?.loading && <p className="text-xs mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Challan dhoondh rahe hain…</p>}
            {lookup?.found && (
              <p className="text-xs mt-1 flex items-center gap-1 text-emerald-800 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Challan mila{lookup.driver ? ` · Driver: ${lookup.driver}` : ''}{lookup.date ? ` · ${lookup.date}` : ''}
              </p>
            )}
            {lookup?.notFound && (
              <p className="text-xs mt-1 flex items-center gap-1 text-amber-800 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" /> Ye challan nahi mila — phir bhi save kar sakte ho
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Truck No <span className="font-normal text-gray-700">(auto from challan)</span></label>
            <input value={truckNo} onChange={(e) => setTruckNo(e.target.value.toUpperCase())} className={inputCls} placeholder="UP78 XX 1234" />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Bhada kitna? <span className="font-normal text-gray-700">(amount)</span></label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold">₹</span>
              <input type="number" inputMode="decimal" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)}
                className="w-full pl-10 pr-4 py-3 border-2 border-gray-300 rounded-xl text-3xl font-extrabold text-black focus:ring-2 focus:ring-blue-500" placeholder="0" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Note <span className="font-normal text-gray-700">(optional)</span></label>
              <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="e.g. Lucknow trip" />
            </div>
          </div>

          <p className="text-sm bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5">
            Save karne par <b>{driverName}</b> ka <b className="text-rose-700">Dena hai ₹{inr(amt)}</b> badh jayega.
          </p>

          <button type="submit" disabled={saving}
            className="w-full py-4 rounded-xl text-white text-lg font-extrabold shadow bg-blue-600 hover:bg-blue-700 disabled:opacity-60 flex items-center justify-center gap-2">
            {saving && <Loader2 className="w-5 h-5 animate-spin" />}
            {saving ? 'Saving…' : 'SAVE BHADA'}
          </button>
        </form>
      </div>
    </div>
  );
}
