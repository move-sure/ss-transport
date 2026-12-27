'use client';

import Link from 'next/link';
import { Plus, Pencil, ArrowUpCircle, AlertTriangle } from 'lucide-react';
import { inr, formatDate } from './helpers';

/**
 * One block of the challan page: Truck hisab / Loading / Unloading / Other labour.
 * section: { title, total, paid, baaki, entries[], breakdown? }
 * kind: 'driver' | 'labour' (decides which khata the ledger name links to)
 */
const CHIP_LABELS = {
  bhada: 'Bhada', toll: 'Toll', sales_tax: 'Sales Tax', other_charge: 'Other',
  unloading: 'Unloading', crossing: 'Crossing', dala_munshiyana: 'Dala', labour_wage: 'Wage',
};

function chipsFor(entry, kind, isLoading) {
  const bd = entry.breakdown;
  if (!bd) return kind === 'driver' ? [['Bhada', entry.amount]] : [];
  return Object.entries(CHIP_LABELS)
    .filter(([k]) => Number(bd[k]) > 0)
    .map(([k, l]) => [isLoading && k === 'unloading' ? 'Loading' : l, bd[k]]);
}

export default function ChallanHisabSection({ section, kind, accent = 'blue', icon: Icon, addLabel, onAdd, onEdit, onPay, hideWhenEmpty = false, isLoading = false }) {
  const entries = section?.entries || [];
  if (hideWhenEmpty && !entries.length) return null;
  const tone = {
    blue: 'from-blue-600 to-blue-500',
    cyan: 'from-cyan-600 to-teal-500',
    violet: 'from-violet-600 to-purple-500',
    gray: 'from-gray-700 to-gray-500',
  }[accent];
  const khata = kind === 'driver' ? '/hub-management/accounts/drivers' : '/hub-management/accounts/labour';

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className={`bg-gradient-to-r ${tone} text-white px-5 py-3 flex items-center gap-3 flex-wrap`}>
        {Icon && <Icon className="w-5 h-5" />}
        <h3 className="text-lg font-extrabold uppercase tracking-wide">{section?.title}</h3>
        <span className="text-2xl font-extrabold ml-2">₹{inr(section?.total)}</span>
        {entries.length > 0 && (
          <span className="text-xs font-semibold bg-white/20 rounded-full px-2.5 py-1">
            Paid ₹{inr(section?.paid)} · Baaki ₹{inr(section?.baaki)}
          </span>
        )}
        {onAdd && (
          <button onClick={onAdd} className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-gray-900 text-sm font-extrabold hover:bg-gray-100">
            <Plus className="w-4 h-4" /> {addLabel}
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="px-5 py-5 flex items-center gap-2 bg-amber-50 text-amber-900">
          <AlertTriangle className="w-5 h-5" />
          <p className="font-bold">Abhi entry nahi</p>
          <span className="text-sm">(no entry yet)</span>
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {entries.map((e) => {
            const chips = chipsFor(e, kind, isLoading || e.labour_type === 'loading');
            return (
              <div key={e.voucher_id} className="px-5 py-3.5 flex items-start gap-4 flex-wrap">
                <div className="flex-1 min-w-[220px]">
                  <Link href={`${khata}?ledger=${e.ledger_id}`} className="text-base font-extrabold text-blue-800 hover:underline">{e.ledger_name}</Link>
                  <p className="text-xs mt-0.5">
                    {e.voucher_no} · {formatDate(e.voucher_date)}{e.phone ? ` · ${e.phone}` : ''}
                    {e.breakdown?.weight ? ` · ${inr(e.breakdown.weight)} kg` : ''}
                  </p>
                  {chips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {chips.map(([l, v]) => (
                        <span key={l} className="px-2 py-0.5 rounded-full bg-gray-100 border border-gray-200 text-xs font-bold">{l} ₹{inr(v)}</span>
                      ))}
                    </div>
                  )}
                  {(e.note || (e.narration && e.narration.includes('|'))) && (
                    <p className="text-xs text-gray-700 mt-1 line-clamp-2">{e.note || e.narration.split('|').slice(1).join(' · ')}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xl font-extrabold">₹{inr(e.amount)}</p>
                  <p className={`text-xs font-bold ${Number(e.baaki) > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {Number(e.baaki) > 0 ? `Baaki ₹${inr(e.baaki)}` : 'Paid ✓'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {Number(e.baaki) > 0 && onPay && (
                    <button onClick={() => onPay(e)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold">
                      <ArrowUpCircle className="w-4 h-4" /> Paisa Diya
                    </button>
                  )}
                  {onEdit && (
                    <button onClick={() => onEdit(e)} title="Edit" className="p-2 rounded-lg border border-gray-300 hover:bg-blue-50 text-blue-800">
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
