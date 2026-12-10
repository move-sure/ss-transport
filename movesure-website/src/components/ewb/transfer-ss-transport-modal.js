'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { X, Loader2, CheckCircle, XCircle, MinusCircle, ArrowRightLeft, RotateCcw, AlertTriangle } from 'lucide-react';
import { transferChallanEwbs, transferEwbNumbers, describeFailure } from '../../utils/ssTransportTransfer';
import { formatEwbNumber } from '../../utils/ewbValidation';

// Challan-wise transfer of SS Movesecure e-way bills to S S Transport: preview -> confirm -> results
export default function TransferSsTransportModal({ challanNo, onClose, onDone }) {
  const [step, setStep] = useState('preview'); // preview | transferring | done
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setPreview(await transferChallanEwbs(challanNo, true));
    setLoading(false);
  }, [challanNo]);

  useEffect(() => { loadPreview(); }, [loadPreview]);

  const busy = loading || step === 'transferring' || retrying;

  const runTransfer = async () => {
    setStep('transferring');
    const data = await transferChallanEwbs(challanNo, false);
    setResult(data);
    setStep('done');
    onDone?.(data);
  };

  const retryFailed = async () => {
    const failed = (result?.results || []).filter((r) => r.status !== 'success').map((r) => r.eway_bill_number);
    if (!failed.length) return;
    setRetrying(true);
    const data = await transferEwbNumbers(failed);
    const byNo = Object.fromEntries((data.results || []).map((r) => [String(r.eway_bill_number).replace(/\D/g, ''), r]));
    const results = (result.results || []).map((r) => {
      const n = byNo[String(r.eway_bill_number).replace(/\D/g, '')];
      return n ? { ...r, status: n.status, message: n.message } : r;
    });
    const transferred = results.filter((r) => r.status === 'success').length;
    const next = {
      ...result,
      results,
      transferred,
      failed: results.length - transferred,
      message: `${transferred}/${results.length} e-way bills transferred to ${result.to_name || 'S S TRANSPORT CORPORATION'}`
    };
    setResult(next);
    setRetrying(false);
    onDone?.(next);
  };

  const found = preview?.eway_bills_found || 0;
  const noEwb = preview?.bilties_without_ewb || [];
  const cancelled = preview?.cancelled_bilties_skipped || [];
  const failedCount = (result?.results || []).filter((r) => r.status !== 'success').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-emerald-600" />
              Transfer SS Movesecure EWB → S S Transport
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Challan #{challanNo} · 09ABUCS5202J1ZV → 09COVPS5556J1ZT
            </p>
          </div>
          <button onClick={onClose} disabled={step === 'transferring'} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-40">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {loading && (
            <div className="flex items-center gap-3 text-sm text-gray-600 py-10 justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-600" /> Checking SS Movesecure e-way bills on this challan...
            </div>
          )}

          {!loading && preview?.status === 'error' && step === 'preview' && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {preview.message || 'Could not load the challan.'}
            </div>
          )}

          {!loading && preview && preview.status !== 'error' && step === 'preview' && (
            <>
              <div className="grid grid-cols-3 gap-3 text-center">
                <Stat label="Bilties on challan" value={preview.total_bilties_on_challan ?? '-'} />
                <Stat label="SS Movesecure bilties" value={preview.ss_movesecure_bilties ?? '-'} />
                <Stat label="E-way bills to transfer" value={found} strong />
              </div>

              {found === 0 ? (
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
                  No SS Movesecure e-way bills on this challan.
                </div>
              ) : (
                <p className="text-sm text-gray-800">
                  Challan {preview.challan_no || challanNo}: <b>{found}</b> SS Movesecure e-way bill{found === 1 ? '' : 's'} will be transferred to <b>{preview.to_name || 'S S TRANSPORT CORPORATION'}</b>.
                </p>
              )}

              {noEwb.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{noEwb.length} SS Movesecure bilt{noEwb.length === 1 ? 'y has' : 'ies have'} no e-way bill number: {noEwb.join(', ')}</span>
                </div>
              )}
              {cancelled.length > 0 && (
                <p className="text-xs text-gray-500">Cancelled bilties skipped: {cancelled.join(', ')}</p>
              )}

              {found > 0 && <ResultTable rows={preview.results || []} />}
            </>
          )}

          {step === 'transferring' && (
            <div className="flex flex-col items-center gap-3 py-10 text-sm text-gray-700">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
              Transferring {found} e-way bill{found === 1 ? '' : 's'}... this can take up to a minute.
            </div>
          )}

          {step === 'done' && result && (
            <>
              <div className={`rounded-xl border p-4 text-sm font-medium ${
                result.status === 'success' ? 'border-green-200 bg-green-50 text-green-800'
                  : result.status === 'partial' ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-red-200 bg-red-50 text-red-800'}`}>
                {result.message}
              </div>
              <ResultTable rows={result.results || []} showStatus />
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t bg-gray-50 rounded-b-2xl">
          {step === 'done' && failedCount > 0 && (
            <button onClick={retryFailed} disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50">
              {retrying ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              Retry failed ({failedCount})
            </button>
          )}
          <button onClick={onClose} disabled={step === 'transferring'}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50">
            {step === 'done' ? 'Close' : 'Cancel'}
          </button>
          {step !== 'done' && found > 0 && preview?.status !== 'error' && (
            <button onClick={runTransfer} disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
              {step === 'transferring' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
              Confirm transfer ({found})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, strong }) {
  return (
    <div className={`rounded-xl border p-3 ${strong ? 'border-emerald-200 bg-emerald-50' : 'border-gray-200 bg-gray-50'}`}>
      <p className={`text-2xl font-bold ${strong ? 'text-emerald-700' : 'text-gray-800'}`}>{value}</p>
      <p className="text-xs text-gray-500">{label}</p>
    </div>
  );
}

function ResultTable({ rows, showStatus = false }) {
  return (
    <div className="border rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-xs text-gray-600 uppercase">
          <tr>
            <th className="px-3 py-2 text-left">#</th>
            <th className="px-3 py-2 text-left">GR</th>
            <th className="px-3 py-2 text-left">Consignee</th>
            <th className="px-3 py-2 text-left">E-Way Bill</th>
            {showStatus && <th className="px-3 py-2 text-left">Status</th>}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r, i) => {
            const fail = r.status && r.status !== 'success' ? describeFailure(r.message) : null;
            return (
              <tr key={`${r.eway_bill_number}-${i}`}>
                <td className="px-3 py-2 text-gray-500">{i + 1}</td>
                <td className="px-3 py-2 font-medium">{r.gr_no || '-'}</td>
                <td className="px-3 py-2 text-gray-700">{r.consignee || '-'}</td>
                <td className="px-3 py-2 font-mono">{formatEwbNumber(r.eway_bill_number)}</td>
                {showStatus && (
                  <td className="px-3 py-2">
                    {r.status === 'success' ? (
                      <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle className="w-4 h-4" /> Transferred</span>
                    ) : fail?.kind === 'skip' ? (
                      <span className="inline-flex items-center gap-1 text-gray-500" title={r.message}><MinusCircle className="w-4 h-4" /> {fail.text}</span>
                    ) : (
                      <span className="inline-flex items-start gap-1 text-red-700" title={r.message}><XCircle className="w-4 h-4 shrink-0 mt-0.5" /> {fail?.text}</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
