'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Loader2, Users, CheckCircle2, Calculator } from 'lucide-react';
import { inr, todayLocalDate, friendlyError } from './helpers';
import ChallanPicker, { getChallan, challanWarning, challanOtherInfo } from './ChallanPicker';

const CHARGE_FIELDS = [
  { key: 'unloading', label: 'Unloading', hint: 'maal utaarna' },
  { key: 'crossing', label: 'Crossing', hint: 'crossing kaam' },
  { key: 'dala_munshiyana', label: 'Dala Munshiyana', hint: 'dala / munshi' },
  { key: 'labour_wage', label: 'Labour Wage', hint: 'mazdoori' },
  { key: 'other_charge', label: 'Other Charge', hint: 'koi aur' },
];

const UNITS = { kg: 1, qtl: 100, ton: 1000 };

// Itemized labour expense — the total is always the sum of the charge
// fields below, never typed in directly, so the breakdown and the total
// can never disagree.
export default function AddLabourExpenseModal({ isOpen, onClose, subtitle, ledgerId, labourName, onSubmit, initialChallan = '' }) {
  const [challanNo, setChallanNo] = useState('');
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(todayLocalDate());
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState(null);
  const [loadInfo, setLoadInfo] = useState(null); // { loading } | { packages, bilties }
  const [charges, setCharges] = useState({});
  const [rate, setRate] = useState('');
  const [unit, setUnit] = useState('qtl');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setChallanNo(''); setWeight(''); setDate(todayLocalDate()); setNote(''); setCharges({});
      setRate(''); setUnit('qtl'); setError(null); setPicked(null); setLoadInfo(null); setSaving(false);
      // opened from Challan Hisab: challan already chosen → fill weight / load
      if (initialChallan) {
        setChallanNo(initialChallan);
        setLoadInfo({ loading: true });
        getChallan(initialChallan, null, ledgerId).then((full) => {
          if (!full) { setLoadInfo(null); return; }
          setPicked(full);
          if (full.total_weight) setWeight(String(full.total_weight));
          setLoadInfo({ packages: full.total_packages, bilties: full.bilty_count ?? full.total_bilty_count });
        }).catch(() => setLoadInfo(null));
      }
    }
  }, [isOpen, initialChallan, ledgerId]);

  const total = useMemo(
    () => CHARGE_FIELDS.reduce((sum, f) => sum + (Number(charges[f.key]) || 0), 0),
    [charges]
  );

  if (!isOpen) return null;

  const setCharge = (key, val) => setCharges((c) => ({ ...c, [key]: val }));
  const rateAmount = Number(weight) > 0 && Number(rate) > 0 ? Math.round((Number(weight) / UNITS[unit]) * Number(rate) * 100) / 100 : 0;

  // Picked a challan → fetch its load totals and fill the weight
  const onPickChallan = async (c) => {
    setChallanNo(c.challan_no);
    setPicked(c);
    if (c._notFound) { setLoadInfo(null); return; }
    setLoadInfo({ loading: true });
    try {
      const full = await getChallan(c.challan_no, null, ledgerId);
      if (full) {
        setPicked({ ...c, ...full });
        if (full.total_weight) setWeight(String(full.total_weight));
        setLoadInfo({ packages: full.total_packages, bilties: full.bilty_count ?? full.total_bilty_count });
      } else setLoadInfo(null);
    } catch (_) {
      setLoadInfo(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (total <= 0) { setError('Kam se kam ek kharcha bharo (fill at least one charge)'); return; }

    setSaving(true);
    setError(null);
    try {
      const payload = { date: date || todayLocalDate() };
      if (challanNo.trim()) payload.challan_no = challanNo.trim();
      if (weight) payload.weight = Number(weight);
      CHARGE_FIELDS.forEach((f) => {
        const val = Number(charges[f.key]);
        if (val > 0) payload[f.key] = val;
      });
      if (note.trim()) payload.narration = `Labour Kharcha${challanNo.trim() ? ` - Challan ${challanNo.trim()}` : ''} | Note: ${note.trim()}`;
      await onSubmit(payload);
    } catch (err) {
      setError(friendlyError(err.message));
      setSaving(false);
    }
  };

  const inp = 'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-black bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
  const warn = challanWarning(picked, 'labour');
  const ln = String(labourName || '').toLowerCase();
  const isLoadingLedger = ln.includes('load') && !ln.includes('unload');
  const fields = CHARGE_FIELDS.map((f) => (isLoadingLedger && f.key === 'unloading' ? { ...f, label: 'Loading', hint: 'maal chadhana' } : f));
  const others = challanOtherInfo(picked, 'labour');

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <form onSubmit={handleSubmit}
        className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-5xl max-h-[96vh] flex flex-col">
        {/* header */}
        <div className="bg-gradient-to-r from-cyan-700 to-blue-600 text-white px-6 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center"><Users className="w-6 h-6" /></div>
            <div>
              <h3 className="text-2xl font-extrabold leading-tight">Kaam jodo</h3>
              <p className="text-sm opacity-90">add labour work{labourName ? <> · <b>{labourName}</b></> : ''}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/20"><X className="w-6 h-6" /></button>
        </div>

        <div className="flex-1 overflow-y-auto lg:overflow-visible p-5 sm:p-6">
          {error && <div className="mb-4 bg-red-50 border border-red-300 text-red-800 text-sm font-semibold rounded-xl px-4 py-3">{error}</div>}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* LEFT: challan + load */}
            <div className="space-y-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">1 · Challan & load</p>

              <div>
                <label className="block text-sm font-bold mb-1">Challan <span className="font-normal text-gray-700">(optional)</span></label>
                <ChallanPicker
                  value={challanNo}
                  mode="labour"
                  ledgerId={ledgerId}
                  autoFocus
                  onSelect={onPickChallan}
                  onClear={() => { setChallanNo(''); setPicked(null); setLoadInfo(null); }}
                />
                {loadInfo?.loading && <p className="text-xs mt-1.5 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Load dekh rahe hain…</p>}
                {picked && !picked._notFound && !loadInfo?.loading && (
                  <p className="text-xs mt-1.5 flex items-center gap-1 font-semibold text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {[picked.truck_number, picked.driver_name,
                      loadInfo?.packages != null && `${loadInfo.packages} nag`,
                      loadInfo?.bilties != null && `${loadInfo.bilties} bilties`].filter(Boolean).join(' · ') || `Challan ${picked.challan_no}`}
                  </p>
                )}
                {warn && <p className="text-xs mt-1 font-bold text-amber-800">⚠ {warn} — dobara jodna hai to save kar sakte ho</p>}
                {others.map((o) => <p key={o} className="text-xs mt-0.5 text-gray-600">ℹ {o}</p>)}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold mb-1">Weight <span className="font-normal text-gray-700 text-xs">(auto)</span></label>
                  <div className="relative">
                    <input type="number" inputMode="decimal" step="0.01" min="0" value={weight} onChange={(e) => setWeight(e.target.value)}
                      className={`${inp} pr-10 text-right font-bold`} placeholder="0" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold">kg</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold mb-1">Date</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inp} />
                </div>
              </div>

              {/* rate helper */}
              <div className="rounded-xl border border-dashed border-blue-300 bg-blue-50/60 p-3">
                <p className="text-sm font-bold flex items-center gap-1.5"><Calculator className="w-4 h-4 text-blue-700" /> Rate se nikalo <span className="font-normal text-gray-700">(optional)</span></p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="text-sm">₹</span>
                  <input type="number" inputMode="decimal" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)}
                    className="w-24 px-2 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white text-right font-bold" placeholder="rate" />
                  <span className="text-sm">per</span>
                  <select value={unit} onChange={(e) => setUnit(e.target.value)} className="px-2 py-2 border border-gray-300 rounded-lg text-sm text-black bg-white font-semibold">
                    <option value="kg">kg</option>
                    <option value="qtl">quintal</option>
                    <option value="ton">ton</option>
                  </select>
                  <span className="text-sm">= <b>₹{inr(rateAmount)}</b></span>
                  <button type="button" disabled={!rateAmount} onClick={() => setCharge('unloading', String(rateAmount))}
                    className="ml-auto px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold disabled:opacity-40">{isLoadingLedger ? 'Loading' : 'Unloading'} mein daalo</button>
                </div>
                {!Number(weight) && <p className="text-xs mt-1 text-gray-700">Pehle weight bharo (ya challan chuno).</p>}
              </div>

              <div>
                <label className="block text-sm font-bold mb-1">Note <span className="font-normal text-gray-700">(optional)</span></label>
                <input value={note} onChange={(e) => setNote(e.target.value)} className={inp} placeholder="e.g. raat ki unloading, 6 aadmi" />
              </div>
            </div>

            {/* RIGHT: charges */}
            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">2 · Kharcha (charges)</p>
                <span className="text-xs font-semibold text-gray-700">jo laga wahi bharo</span>
              </div>
              <div className="space-y-2.5">
                {fields.map((f) => {
                  const filled = Number(charges[f.key]) > 0;
                  return (
                    <div key={f.key} className={`grid grid-cols-[1fr_170px] items-center gap-3 rounded-xl px-3 py-2 border ${filled ? 'bg-white border-blue-300' : 'border-transparent'}`}>
                      <label className="text-sm font-bold leading-tight">
                        {f.label}
                        <span className="block text-xs font-normal text-gray-700">{f.hint}</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold">₹</span>
                        <input type="number" inputMode="decimal" step="0.01" min="0"
                          value={charges[f.key] || ''} onChange={(e) => setCharge(f.key, e.target.value)}
                          className={`${inp} pl-7 text-right font-bold`} placeholder="0" />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-auto pt-3">
                <div className="flex items-center justify-between rounded-xl bg-gray-900 text-white px-4 py-3">
                  <span className="text-sm font-bold uppercase tracking-wide">Kul kharcha</span>
                  <span className="text-3xl font-extrabold">₹{inr(total)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* footer */}
        <div className="flex-shrink-0 border-t border-gray-200 px-5 sm:px-6 py-4 flex items-center gap-4 flex-wrap bg-white rounded-b-2xl">
          <p className="text-sm flex-1 min-w-[220px]">
            {subtitle || <>Save karne par {labourName || 'labour'} ka <b className="text-rose-700">Dena hai</b> badh jayega.</>}
            {total > 0 && <> <b className="text-rose-700 text-base">+₹{inr(total)}</b></>}
          </p>
          <button type="button" onClick={onClose} className="px-5 py-3 rounded-xl border border-gray-300 font-bold hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving}
            className="px-8 py-3 rounded-xl text-white text-lg font-extrabold shadow bg-blue-600 hover:bg-blue-700 disabled:opacity-60 flex items-center justify-center gap-2 min-w-[200px]">
            {saving && <Loader2 className="w-5 h-5 animate-spin" />}
            {saving ? 'Saving…' : `SAVE KAAM${total ? ` ₹${inr(total)}` : ''}`}
          </button>
        </div>
      </form>
    </div>
  );
}
