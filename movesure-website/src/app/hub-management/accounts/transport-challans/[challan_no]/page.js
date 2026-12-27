'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, AlertCircle, ArrowLeft, Wand2, RefreshCw, ClipboardList, AlertTriangle, PackageOpen, ListChecks } from 'lucide-react';
import { useAuth } from '@/app/utils/auth';
import { transportLedgersApi } from '@/components/hub-management/accounts/api';
import { formatDate, formatINR } from '@/components/hub-management/accounts/helpers';
import { canEditAdvanced } from '@/components/hub-management/accounts/LedgerEditModal';
import BiltyAssignTable from '@/components/hub-management/accounts/transport-ledgers/BiltyAssignTable';
import AutoAssignModal from '@/components/hub-management/accounts/transport-ledgers/AutoAssignModal';
import HubUnloadTable from '@/components/hub-management/accounts/transport-ledgers/HubUnloadTable';
import HubProgressBar from '@/components/hub-management/accounts/transport-ledgers/HubProgressBar';
import CompleteChallanButton from '@/components/hub-management/accounts/transport-ledgers/CompleteChallanButton';

// One received challan: mark every bilty's unloading status (crossing / godown / short / nahi aaya), then Complete.
export default function HubChallanPage() {
  const { challan_no: raw } = useParams();
  const challanNo = decodeURIComponent(raw || '');
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAuto, setShowAuto] = useState(false);
  const [view, setView] = useState('unload'); // unload | ledger
  const [highlight, setHighlight] = useState([]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await transportLedgersApi.challan(challanNo);
      setData(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load challan');
    } finally {
      setLoading(false);
    }
  }, [challanNo]);

  useEffect(() => { if (challanNo) load(); }, [challanNo, load]);

  const c = data?.challan;
  const t = data?.totals;
  const hc = data?.hub_counts;
  const completion = data?.completion;
  const bilties = data?.bilties || [];
  const done = Number(hc?.done) || 0;
  const total = Number(hc?.total) || bilties.length;

  return (
    <div className="px-4 sm:px-6 py-5 w-full text-black space-y-4">
      <button onClick={() => router.push('/hub-management/accounts/transport-challans')} className="inline-flex items-center gap-1.5 text-sm font-bold">
        <ArrowLeft className="w-4 h-4" /> Hub Challans
      </button>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 font-semibold rounded-xl px-4 py-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" /> {error}
        </div>
      )}
      {data && data.hub_ready === false && (
        <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-900 font-semibold rounded-xl px-4 py-3">
          <AlertTriangle className="w-5 h-5" /> Hub status not set up yet (migration 033 pending) — sirf ledger assign chalega.
        </div>
      )}

      {/* header card */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl font-extrabold">Challan {challanNo}</h1>
              {completion?.state === 'ready' && <span className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold">Ready to complete</span>}
              {completion?.state === 'in_progress' && <span className="px-3 py-1 rounded-full bg-gray-100 border border-gray-300 text-xs font-extrabold">Unloading in progress</span>}
            </div>
            <p className="text-sm font-semibold mt-1">
              {c ? formatDate(c.date) : ''}
              {c?.received_at_hub_timing ? ` · received ${new Date(c.received_at_hub_timing).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
            <Link href={`/hub-management/accounts/challans/${encodeURIComponent(challanNo)}`} className="inline-flex items-center gap-1 mt-1 text-xs font-bold text-indigo-700 hover:underline">
              <ClipboardList className="w-3.5 h-3.5" /> Challan Hisab ▸
            </Link>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={load} className="p-3 rounded-xl border border-gray-300 hover:bg-gray-50" title="Refresh"><RefreshCw className="w-5 h-5" /></button>
            <button onClick={() => setShowAuto(true)} disabled={!t || t.assigned >= t.bilties}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-gray-900 font-bold hover:bg-gray-50 disabled:opacity-40" title="Ledger auto-assign (dry run first)">
              <Wand2 className="w-5 h-5" /> Auto-assign
            </button>
            {data?.hub_ready !== false && (
              <CompleteChallanButton challanNo={challanNo} counts={hc} completion={completion} userId={user?.id}
                canReopen={canEditAdvanced(user)} onDone={load}
                onPending={(grs) => { setView('unload'); setHighlight(grs); }} />
            )}
          </div>
        </div>

        {/* progress */}
        {hc && (
          <div className="mt-4">
            <div className="flex items-end justify-between mb-1.5">
              <p className="text-sm font-extrabold">{done}/{total} bilties marked</p>
              <p className="text-xs font-semibold">{t ? `Ledger: ${t.assigned}/${t.bilties} assigned` : ''}</p>
            </div>
            <HubProgressBar counts={hc} showLegend height="h-3.5" />
          </div>
        )}
      </div>

      {/* totals */}
      {t && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ['Bilties', t.bilties, ''],
            ['Pending', hc?.pending ?? '-', Number(hc?.pending) ? 'text-amber-700' : 'text-emerald-700'],
            ['To-pay total', `₹${formatINR(t.to_pay_total)}`, ''],
            ['Paid total', `₹${formatINR(t.paid_total)}`, ''],
          ].map(([l, v, cls]) => (
            <div key={l} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs font-bold uppercase tracking-wide">{l}</p>
              <p className={`text-2xl font-extrabold mt-1 ${cls}`}>{v}</p>
            </div>
          ))}
        </div>
      )}

      {/* view switch */}
      <div className="inline-flex rounded-xl border border-gray-300 bg-white p-1">
        <button onClick={() => setView('unload')} className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-extrabold ${view === 'unload' ? 'bg-gray-900 text-white' : 'hover:bg-gray-100'}`}>
          <PackageOpen className="w-4 h-4" /> Unloading status
        </button>
        <button onClick={() => setView('ledger')} className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-extrabold ${view === 'ledger' ? 'bg-gray-900 text-white' : 'hover:bg-gray-100'}`}>
          <ListChecks className="w-4 h-4" /> Ledger assign (kaat / pf)
        </button>
      </div>

      {view === 'unload' && data?.hub_ready !== false ? (
        <HubUnloadTable challanNo={challanNo} rows={bilties} loading={loading} userId={user?.id} onChanged={load} highlight={highlight} />
      ) : (
        <BiltyAssignTable rows={bilties} loading={loading} userId={user?.id} onAssigned={load} />
      )}

      {showAuto && <AutoAssignModal challanNo={challanNo} userId={user?.id} onClose={() => setShowAuto(false)} onDone={load} />}
    </div>
  );
}
