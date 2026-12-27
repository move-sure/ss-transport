'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Loader2, Pencil, ChevronRight, ChevronDown, History, AlertTriangle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ledgerApi } from './api';
import { inr, friendlyError } from './helpers';
import { customAlert } from '@/components/common/alert-system';

/**
 * "Details badlo" — edit a ledger's name, note (description) and contact details.
 * PUT /api/ledger/ledgers/{id} with only the changed fields + updated_by.
 *
 * ledger:     the ledger object the screen already has (detail.ledger)
 * balance:    optional { balance, balance_type } — shows the rename hint when non-zero
 * advanced:   accountant / owner → opening balance + deactivate
 * extra:      optional node rendered under Naam (e.g. Party Ledger's "party name too" tick box)
 * onSaved(updatedLedger, changedFields)
 */

const FIELDS = ['name', 'description', 'phone', 'address', 'gstin', 'pan', 'email', 'credit_period_days', 'credit_limit',
  'opening_balance', 'opening_balance_type', 'opening_balance_date'];

const str = (v) => (v === null || v === undefined ? '' : String(v));

export function canEditAdvanced(user) {
  return !!(user?.is_staff || /owner|admin|account|manager|malik/i.test(String(user?.post || '')));
}

export default function LedgerEditModal({ isOpen, onClose, ledger, balance, userId, advanced = false, extra, onSaved, onDeactivated }) {
  const router = useRouter();
  const original = useMemo(() => Object.fromEntries(FIELDS.map((k) => [k, str(ledger?.[k])])), [ledger]);
  const [form, setForm] = useState(original);
  const [showMore, setShowMore] = useState(false);
  const [showOpening, setShowOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [nameError, setNameError] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setForm({ ...original, opening_balance_type: original.opening_balance_type || 'dr' });
      setShowMore(!!(original.email || original.credit_period_days || original.credit_limit));
      setShowOpening(false); setError(null); setNameError(null); setSaving(false); setDeactivating(false);
    }
  }, [isOpen, original]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const changed = useMemo(() => {
    const out = {};
    FIELDS.forEach((k) => {
      if (!advanced && k.startsWith('opening_')) return;
      const a = str(form[k]).trim();
      const b = str(original[k]).trim();
      if (k === 'opening_balance_type' && !original.opening_balance && !form.opening_balance) return;
      if (a !== b) out[k] = a;
    });
    return out;
  }, [form, original, advanced]);

  if (!isOpen || !ledger) return null;

  const phoneDigits = str(form.phone).replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const hasBalance = Number(balance?.balance) > 0;
  const nothing = Object.keys(changed).length === 0;

  const validate = () => {
    if (!str(form.name).trim()) return 'Naam zaroori hai (name is required)';
    if (str(form.phone).trim() && phoneDigits.length !== 10) return 'Phone 10 digit ka hona chahiye';
    if (str(form.gstin).trim() && str(form.gstin).trim().length !== 15) return 'GSTIN 15 characters ka hota hai';
    if (str(form.description).length > 500) return 'Note 500 characters se zyada nahi';
    return null;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving || nothing) return;
    const v = validate();
    if (v) { setError(v); return; }
    if (changed.opening_balance !== undefined || changed.opening_balance_type || changed.opening_balance_date) {
      if (!window.confirm('Opening balance badalne se saare balance badal jayenge. Pakka?')) return;
    }
    const body = { ...changed };
    if (body.phone !== undefined) body.phone = body.phone ? phoneDigits : '';
    if (body.gstin !== undefined) body.gstin = body.gstin.toUpperCase();
    if (body.pan !== undefined) body.pan = body.pan.toUpperCase();
    ['credit_period_days', 'credit_limit', 'opening_balance'].forEach((k) => {
      if (body[k] !== undefined) body[k] = body[k] === '' ? null : Number(body[k]);
    });
    if (body.opening_balance_date === '') body.opening_balance_date = null;

    setSaving(true); setError(null); setNameError(null);
    try {
      const res = await ledgerApi.ledgers.update(ledger.id, { ...body, updated_by: userId });
      customAlert('Details saved ✓', 'success');
      await onSaved?.({ ...ledger, ...body, ...(res?.data || {}) }, body);
    } catch (err) {
      if (err.status === 409 || /already exists/i.test(err.message || '')) {
        setNameError('Ye naam is branch mein pehle se hai (this name already exists in this branch)');
      } else setError(friendlyError(err.message));
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!window.confirm(`"${ledger.name}" ko band (deactivate) karein?`)) return;
    setDeactivating(true); setError(null);
    try {
      await ledgerApi.ledgers.deactivate(ledger.id, { updated_by: userId, deactivated_by: userId });
      customAlert('Ledger deactivated', 'success');
      onDeactivated?.();
    } catch (err) {
      setError(friendlyError(err.message));
      setDeactivating(false);
    }
  };

  const inp = 'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-black bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
  const lbl = 'block text-sm font-bold mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4">
      <form onSubmit={handleSave} className="bg-white text-black rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl max-h-[95vh] flex flex-col">
        <div className="bg-gradient-to-r from-gray-900 to-gray-700 text-white px-6 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center"><Pencil className="w-5 h-5" /></div>
            <div>
              <h3 className="text-xl font-extrabold">Details badlo</h3>
              <p className="text-xs opacity-90">change name, note & contact · {ledger.name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/20"><X className="w-6 h-6" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm font-semibold rounded-xl px-4 py-3">{error}</div>}

          <div>
            <label className={lbl}>Naam <span className="text-rose-600">*</span></label>
            <input value={form.name} onChange={(e) => { set('name', e.target.value); setNameError(null); }} className={`${inp} text-lg font-bold ${nameError ? 'border-rose-500' : ''}`} autoFocus />
            {nameError && <p className="text-xs mt-1 font-bold text-rose-700">{nameError}</p>}
            {changed.name !== undefined && hasBalance && !nameError && (
              <p className="text-xs mt-1 font-semibold text-amber-800 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Naam badalne se purani entries bhi naye naam se dikhengi (balance ₹{inr(balance.balance)})
              </p>
            )}
            {extra}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className={lbl}>Note <span className="font-normal text-gray-700">(description, optional)</span></label>
              <span className={`text-xs font-semibold ${str(form.description).length > 500 ? 'text-rose-700' : 'text-gray-700'}`}>{str(form.description).length}/500</span>
            </div>
            <textarea rows={3} maxLength={520} value={form.description} onChange={(e) => set('description', e.target.value)} className={inp}
              placeholder="e.g. Truck owner, 2 trucks. Bhada har mahine ke end mein." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={lbl}>Phone</label>
              <input value={form.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" className={inp} placeholder="10 digit" />
            </div>
            <div>
              <label className={lbl}>Address</label>
              <input value={form.address} onChange={(e) => set('address', e.target.value)} className={inp} placeholder="e.g. Transport Nagar, Kanpur" />
            </div>
            <div>
              <label className={lbl}>GSTIN</label>
              <input value={form.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} className={`${inp} font-mono`} placeholder="15 characters" />
            </div>
            <div>
              <label className={lbl}>PAN</label>
              <input value={form.pan} onChange={(e) => set('pan', e.target.value.toUpperCase())} maxLength={10} className={`${inp} font-mono`} />
            </div>
          </div>

          <button type="button" onClick={() => setShowMore((v) => !v)} className="flex items-center gap-1 text-sm font-bold">
            {showMore ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />} More: Email · Credit days · Credit limit
          </button>
          {showMore && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={lbl}>Email</label>
                <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inp} />
              </div>
              <div>
                <label className={lbl}>Credit days</label>
                <input type="number" min="0" value={form.credit_period_days} onChange={(e) => set('credit_period_days', e.target.value)} className={inp} />
              </div>
              <div>
                <label className={lbl}>Credit limit ₹</label>
                <input type="number" min="0" value={form.credit_limit} onChange={(e) => set('credit_limit', e.target.value)} className={inp} />
              </div>
            </div>
          )}

          {advanced && (
            <>
              <button type="button" onClick={() => setShowOpening((v) => !v)} className="flex items-center gap-1 text-sm font-bold">
                {showOpening ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />} Opening balance <span className="font-normal text-gray-700">(accountant only)</span>
              </button>
              {showOpening && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                  <p className="text-xs font-semibold text-amber-900">Ise badalne se is date ke baad ke saare balance badal jayenge.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={lbl}>Amount ₹</label>
                      <input type="number" min="0" step="0.01" value={form.opening_balance} onChange={(e) => set('opening_balance', e.target.value)} className={inp} />
                    </div>
                    <div>
                      <label className={lbl}>Kiska?</label>
                      <select value={form.opening_balance_type || 'dr'} onChange={(e) => set('opening_balance_type', e.target.value)} className={inp}>
                        <option value="dr">Lena hai (Dr)</option>
                        <option value="cr">Dena hai (Cr)</option>
                      </select>
                    </div>
                    <div>
                      <label className={lbl}>Date</label>
                      <input type="date" value={str(form.opening_balance_date).slice(0, 10)} onChange={(e) => set('opening_balance_date', e.target.value)} className={inp} />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex-shrink-0 border-t border-gray-200 px-5 sm:px-6 py-4 flex items-center gap-3 flex-wrap">
          <button type="button" onClick={() => router.push(`/hub-management/accounts/audit-log?entity_type=ledger&entity_id=${ledger.id}`)}
            className="inline-flex items-center gap-1 text-sm font-bold text-blue-800 hover:underline">
            <History className="w-4 h-4" /> History
          </button>
          {advanced && ledger.is_active !== false && (
            <button type="button" onClick={handleDeactivate} disabled={deactivating}
              className="text-sm font-bold text-rose-700 hover:underline disabled:opacity-50">
              {deactivating ? 'Deactivating…' : 'Deactivate'}
            </button>
          )}
          <div className="ml-auto flex gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl border border-gray-300 font-bold hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={saving || nothing}
              className="px-7 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold disabled:opacity-50 flex items-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} {nothing ? 'Kuch nahi badla' : 'SAVE'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
