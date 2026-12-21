'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ChevronLeft, RefreshCw, Loader2, Search, Lightbulb, Link2, Plus, CheckCircle, Truck, Printer, Eye, Info } from 'lucide-react';
import Navbar from '../../../../components/dashboard/navbar';
import { useAuth } from '../../../utils/auth';
import { getChallan, markDownloaded, fmtDate, money } from '../../../../components/invoice/bilty-link-api';
import { BillStatusBadge, BillChip, CancelledBillChip, DownloadBadge, ApiNotice } from '../../../../components/invoice/bill-badges';
import { linkWithConfirm } from '../../../../components/invoice/link-bilty-modal';
import { printBillDirect, loadBillForPrint } from '../../../../components/invoice/print-bill';

const InvoicePrintModal = dynamic(() => import('../../../../components/invoice/invoice-print-modal'), { ssr: false });

// Billed bilties are grouped by firm in this order; other firms follow A-Z
const FIRM_ORDER = ['KOMALEY', 'RITA', 'N.S', 'KUNAL'];
const firmRank = (name) => {
  const n = String(name || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const i = FIRM_ORDER.findIndex((f) => n.startsWith(f) || n.startsWith(f.replace(/\./g, '')) || n.startsWith(f.replace(/\./g, '. ')));
  return i === -1 ? FIRM_ORDER.length : i;
};
const firmOf = (b) => String(b.bills?.[0]?.seller_name || '').trim().toUpperCase();
const byFirm = (x, y) => firmRank(firmOf(x)) - firmRank(firmOf(y)) || firmOf(x).localeCompare(firmOf(y));

const notDownloaded = (b) => (b.bills || []).some((x) => !x.is_downloaded);
const allDownloaded = (b) => (b.bills || []).length > 0 && !notDownloaded(b);

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'NO_BILL', label: '🔴 No bill' },
  { id: 'BILLED', label: '✅ Billed' },
  { id: 'PARTY_ONLY', label: 'Party only' },
  { id: 'BILL_CANCELLED', label: '⛔ Bill cancelled / moved' },
  { id: 'NOT_DOWNLOADED', label: '⬇ Not downloaded' },
  { id: 'MANUAL', label: 'Manual only' },
];

// One challan: every bilty with its bills, suggestions for the unbilled ones
export default function InvoiceChallanPage() {
  const { challan_no: challanNo } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('BILLED'); // open on the billed bilties, grouped by firm
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(null);
  const [toast, setToast] = useState('');
  const [printing, setPrinting] = useState(null); // bill id being printed, or 'all'
  const [preview, setPreview] = useState(null);   // bill data shown in the preview window
  const [showKioskHelp, setShowKioskHelp] = useState(false);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 4000); };

  // Straight to the printer (no preview) in the firm's template
  const printOne = async (bill) => {
    setPrinting(bill.id);
    try {
      await printBillDirect(bill.id);
      await markDownloaded(bill.id, { by: user?.id });
      flash(`${bill.invoice_no} sent to printer`);
      load(); // row turns green
    }
    catch (err) { alert(`Could not print ${bill.invoice_no}: ${err.message}`); }
    finally { setPrinting(null); }
  };
  const previewOne = async (bill) => {
    setPrinting(bill.id);
    try { setPreview(await loadBillForPrint(bill.id)); }
    catch (err) { alert(`Could not load ${bill.invoice_no}: ${err.message}`); }
    finally { setPrinting(null); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setRes(await getChallan(challanNo));
    setLoading(false);
  }, [challanNo]);

  useEffect(() => { load(); }, [load]);

  const data = res?.ok ? res.data : null;
  const summary = data?.summary || {};
  const challan = data?.challan || {};

  const rows = useMemo(() => {
    // no bill first, then bill cancelled, party only, billed (manual before regular, by GR as the API sends)
    const order = { NO_BILL: 0, BILL_CANCELLED: 1, NOT_FOUND: 2, PARTY_ONLY: 3, BILLED: 4 };
    const list = (data?.bilties || []).map((b, i) => ({ b, i }))
      .sort((x, y) => (order[x.b.bill_status] ?? 9) - (order[y.b.bill_status] ?? 9)
        || (x.b.bill_status === 'BILLED' ? byFirm(x.b, y.b) : 0) || x.i - y.i)
      .map((x) => x.b);
    const q = search.trim().toLowerCase();
    return list.filter((b) => {
      if (filter === 'MANUAL' && b.source !== 'MANUAL') return false;
      if (filter === 'NOT_DOWNLOADED' && !notDownloaded(b)) return false;
      if (!['all', 'MANUAL', 'NOT_DOWNLOADED'].includes(filter) && b.bill_status !== filter) return false;
      if (!q) return true;
      return [b.gr_no, b.pvt_marks, b.station, b.station_name, b.consignor, b.consignee,
        ...(b.bills || []).map((x) => x.invoice_no), ...(b.cancelled_bills || []).flatMap((x) => [x.invoice_no, x.moved_to_gr_no, x.current_gr_no])]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [data, filter, search]);

  const allBills = useMemo(() => {
    const seen = new Map();
    (data?.bilties || []).forEach((b) => (b.bills || []).forEach((x) => { if (!seen.has(x.id) && x.status !== 'CANCELLED') seen.set(x.id, { ...x, gr_no: b.gr_no }); }));
    // print in firm order too: Komaley, Rita, N.S, Kunal, others
    return [...seen.values()].sort((x, y) => firmRank(x.seller_name) - firmRank(y.seller_name)
      || String(x.seller_name || '').trim().localeCompare(String(y.seller_name || '').trim()));
  }, [data]);

  const printAll = async () => {
    if (!allBills.length) return;
    if (!window.confirm(`Print all ${allBills.length} bills of challan ${challan.challan_no || challanNo}, each in its firm's template?`)) return;
    setPrinting('all');
    let done = 0;
    for (const bill of allBills) {
      try { await printBillDirect(bill.id); await markDownloaded(bill.id, { by: user?.id }); done += 1; }
      catch (err) { console.error(bill.invoice_no, err); }
      await new Promise((r) => setTimeout(r, 1500)); // let each job spool before the next
    }
    setPrinting(null);
    flash(`${done} of ${allBills.length} bills sent to printer`);
    load();
  };

  const count = (id) => (data?.bilties || []).filter((b) => (id === 'all' ? true : id === 'MANUAL' ? b.source === 'MANUAL' : id === 'NOT_DOWNLOADED' ? notDownloaded(b) : b.bill_status === id)).length;

  const link = async (b, bill) => {
    setBusy(`${b.station_bilty_id || b.bilty_id}:${bill.id}`);
    const out = await linkWithConfirm(bill.id, {
      station_bilty_id: b.station_bilty_id || undefined, bilty_id: b.bilty_id || undefined,
      challan_no: challan.challan_no || challanNo, link_type: 'SUGGESTED', linked_by: user?.id
    });
    setBusy(null);
    if (out.ok) { setToast(out.message || 'Linked'); setTimeout(() => setToast(''), 4000); load(); }
    else if (out.message !== 'Not linked') alert(out.message);
  };

  const createBill = (b) => {
    const q = new URLSearchParams({
      ...(b.station_bilty_id ? { station_bilty_id: b.station_bilty_id } : {}),
      ...(b.bilty_id ? { bilty_id: b.bilty_id } : {}),
      gr_no: b.gr_no || '', challan_no: challan.challan_no || challanNo,
      pvt_marks: b.pvt_marks || '', packages: String(b.packages || ''),
      station: b.station || '', weight: String(b.weight || ''), source: b.source || ''
    });
    router.push(`/invoice/create?${q}`);
  };

  return (
    <div className="min-h-screen bg-gray-50 text-black">
      <Navbar />
      <div className="w-full px-4 sm:px-6 py-5 space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => router.push('/invoice?tab=challans')} className="p-1.5 hover:bg-gray-200 rounded-lg text-black"><ChevronLeft className="h-5 w-5" /></button>
          <div>
            <h1 className="text-lg font-bold text-black flex items-center gap-2">
              <Truck className="h-5 w-5 text-blue-600" /> Challan {challan.challan_no || challanNo}
              {data && <span className="text-sm font-normal text-black">· {fmtDate(challan.date)} · {challan.is_dispatched ? `dispatched ${fmtDate(challan.dispatch_date)}` : 'not dispatched'}</span>}
            </h1>
          </div>
          <button onClick={load} disabled={loading} className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm hover:bg-gray-100">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <ApiNotice res={res} onRetry={load} />
        {toast && <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"><CheckCircle className="h-4 w-4" /> {toast}</div>}

        {data && (
          <>
            {/* Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-9 gap-3">
              {[
                ['Bilties', summary.total_bilties, 'text-black'],
                ['Manual', summary.manual_bilties, 'text-black'],
                ['Billed', summary.billed, 'text-green-700'],
                ['No bill', summary.no_bill, summary.no_bill ? 'text-red-600' : 'text-black'],
                ['Party only', summary.party_only, 'text-black'],
                ['Bill cancelled', summary.bill_cancelled || 0, summary.bill_cancelled ? 'text-orange-700' : 'text-black'],
                ['Bills used', summary.bills_used, 'text-blue-700'],
                ['Bills amount', money(summary.bills_amount), 'text-blue-700'],
                ['Downloaded', `${summary.bills_downloaded ?? 0} / ${(summary.bills_downloaded ?? 0) + (summary.bills_not_downloaded ?? 0)}`,
                  summary.bills_not_downloaded ? 'text-orange-700' : 'text-green-700'],
              ].map(([l, v, c]) => (
                <div key={l} className="rounded-xl border border-gray-200 bg-white px-4 py-3">
                  <p className={`text-xl font-bold ${c}`}>{v ?? 0}</p>
                  <p className="text-[11px] text-black uppercase tracking-wide">{l}</p>
                </div>
              ))}
            </div>
            {(summary.by_seller || []).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-black">Firms:</span>
                {summary.by_seller.map((s) => (
                  <span key={s.seller_name} className="rounded-full border border-gray-200 bg-white px-2.5 py-1">
                    <b>{(s.seller_name || '').trim()}</b> · {s.bills} bill{s.bills === 1 ? '' : 's'} · {money(s.amount)}
                  </span>
                ))}
              </div>
            )}

            {showKioskHelp && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-black space-y-1">
                <p className="font-bold">Print without the print dialog (one-time setup on the billing computer)</p>
                <p>1. Close every Chrome window. 2. Right-click the Chrome shortcut → <b>Properties</b>. 3. At the end of <b>Target</b> add a space and <code className="bg-white px-1 rounded">--kiosk-printing</code>:</p>
                <p><code className="bg-white px-1 rounded text-xs">&quot;C:\Program Files\Google\Chrome\Application\chrome.exe&quot; --kiosk-printing</code></p>
                <p>4. Open Chrome from that shortcut. <b>🖨 Print</b> now goes straight to the default printer. Without it, Chrome shows its normal print dialog. <b>👁 Preview</b> always opens the preview window.</p>
              </div>
            )}

            {/* Filters */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100 bg-gray-50/50">
                {FILTERS.map((f) => (
                  <button key={f.id} onClick={() => setFilter(f.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border ${filter === f.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-black border-gray-200 hover:bg-gray-100'}`}>
                    {f.label} <span className="font-bold">{count(f.id)}</span>
                  </button>
                ))}
                {allBills.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button onClick={printAll} disabled={!!printing}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50">
                      {printing === 'all' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
                      Print all billed ({allBills.length})
                    </button>
                    <button onClick={() => setShowKioskHelp((v) => !v)} title="Print without the print dialog" className="p-1 rounded-lg text-black hover:bg-gray-100">
                      <Info className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <div className="relative ml-auto">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-black" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="GR, marks, station, party, bill…"
                    className="w-60 border border-gray-200 rounded-lg pl-8 pr-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
                </div>
              </div>

              {/* Bilties */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse [&_th]:border [&_th]:border-gray-200 [&_td]:border [&_td]:border-gray-200 [&_th]:whitespace-nowrap">
                  <thead className="bg-gray-50 text-[11px] font-semibold text-black uppercase">
                    <tr>
                      <th className="px-3 py-2 text-left">GR</th><th className="px-3 py-2 text-left">Station</th><th className="px-3 py-2 text-left">Marks</th>
                      <th className="px-3 py-2 text-right">Pkg</th><th className="px-3 py-2 text-left">Contents</th>
                      <th className="px-3 py-2 text-left">Consignor</th><th className="px-3 py-2 text-left">Consignee</th><th className="px-3 py-2 text-left">Bill</th><th className="px-2 py-2 text-center">Downloaded</th><th className="px-2 py-2 text-center">Print</th><th className="px-2 py-2 text-center">Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((b, i) => {
                      const key = b.station_bilty_id || b.bilty_id || `${b.gr_no}-${i}`;
                      const needsBill = b.bill_status === 'NO_BILL' || b.bill_status === 'PARTY_ONLY';
                      return (
                        <tr key={key} className={allDownloaded(b) ? 'bg-green-100' : b.bill_status === 'NO_BILL' ? 'bg-red-50/30' : b.bill_status === 'BILL_CANCELLED' ? 'bg-orange-50/40' : ''}>
                          <td className="px-3 py-2 align-top">
                            <span className="text-lg font-extrabold leading-tight">{b.gr_no}</span>
                            <div className="text-[10px] text-black">{fmtDate(b.date)}</div>
                          </td>
                          <td className="px-3 py-2 align-top" title={b.station_name}>{b.station || '-'}</td>
                          <td className="px-3 py-2 align-top font-medium">{b.pvt_marks || '-'}</td>
                          <td className="px-3 py-2 align-top text-right">{b.packages ?? '-'}</td>
                          <td className="px-3 py-2 align-top text-xs">{b.contents || '-'}</td>
                          <td className="px-3 py-2 align-top text-xs max-w-[180px]">{b.consignor || '—'}</td>
                          <td className="px-3 py-2 align-top text-xs max-w-[180px]">{b.consignee || '—'}</td>
                          <td className="px-3 py-2 align-top">
                            {/* one bill per line; its Print / Preview sit on the same line in the Actions column */}
                            {(b.bills || []).length > 0 ? (
                              <div className="flex flex-col gap-1.5">
                                {b.bills.map((bill) => (
                                  <div key={bill.link_id || bill.id} className="flex h-7 items-center"><BillChip bill={bill} hideDownload /></div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex h-7 items-center"><BillStatusBadge status={b.bill_status} /></div>
                            )}
                            {(b.cancelled_bills || []).length > 0 && (
                              <div className="mt-1.5 space-y-1">
                                {b.cancelled_bills.map((cb) => <CancelledBillChip key={cb.link_id || cb.id} bill={cb} />)}
                              </div>
                            )}
                            {needsBill && (b.suggested_bills || []).length > 0 && (
                              <div className="mt-1.5 space-y-1">
                                {b.suggested_bills.slice(0, 3).map((s) => {
                                  const k = `${b.station_bilty_id || b.bilty_id}:${s.id}`;
                                  return (
                                    <div key={s.id} className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px]">
                                      <Lightbulb className="h-3 w-3 text-amber-500" />
                                      <span className="font-mono font-semibold">{s.invoice_no}</span>
                                      <span>{(s.seller_name || '').trim()} → {s.buyer_name}</span>
                                      {s.pvt_marks && <span className="text-amber-800">{s.pvt_marks}</span>}
                                      <span className="font-semibold">{money(s.total_amount)}</span>
                                      <span className={`font-bold ${s.score >= 80 ? 'text-green-700' : 'text-amber-700'}`}>{s.score}</span>
                                      <button onClick={() => link(b, s)} disabled={!!busy}
                                        className="ml-auto inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                                        {busy === k ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />} Link
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          {/* Downloaded column: one badge per bill, same line as the bill */}
                          <td className="px-2 py-2 align-top text-center">
                            {(b.bills || []).length > 0 && (
                              <div className="flex flex-col items-center gap-1.5">
                                {b.bills.map((bill) => (
                                  <div key={bill.link_id || bill.id} className="flex h-7 items-center"><DownloadBadge bill={bill} /></div>
                                ))}
                              </div>
                            )}
                          </td>
                          {(b.bills || []).length > 0 ? (
                            <>
                              {/* Print column: one button per bill, on the same line as the bill */}
                              <td className="px-2 py-2 align-top text-center">
                                <div className="flex flex-col items-center gap-1.5">
                                  {b.bills.map((bill) => (
                                    <div key={bill.link_id || bill.id} className="flex h-7 items-center">
                                      <button onClick={() => printOne(bill)} disabled={!!printing} title={`Print ${bill.invoice_no} now (firm's template, no preview)`}
                                        className="inline-flex w-20 items-center justify-center gap-1 rounded-md bg-green-600 py-1 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                                        {printing === bill.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} Print
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </td>
                              {/* Preview column */}
                              <td className="px-2 py-2 align-top text-center">
                                <div className="flex flex-col items-center gap-1.5">
                                  {b.bills.map((bill) => (
                                    <div key={bill.link_id || bill.id} className="flex h-7 items-center">
                                      <button onClick={() => previewOne(bill)} disabled={!!printing} title={`Preview ${bill.invoice_no}`}
                                        className="inline-flex w-20 items-center justify-center gap-1 rounded-md border border-gray-300 bg-white py-1 text-xs font-semibold text-black hover:bg-gray-100 disabled:opacity-50">
                                        <Eye className="h-3.5 w-3.5" /> Preview
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </>
                          ) : (
                            <td colSpan={2} className="px-2 py-2 align-top text-center">
                              {['NO_BILL', 'PARTY_ONLY'].includes(b.bill_status) && (
                                <div className="flex h-7 items-center justify-center">
                                  <button onClick={() => createBill(b)} title="Create bill for this bilty"
                                    className="inline-flex w-[166px] items-center justify-center gap-1 rounded-md border border-blue-300 bg-white py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                                    <Plus className="h-3.5 w-3.5" /> Create bill
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr><td colSpan={11} className="px-4 py-10 text-center text-sm text-black">No bilties match</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        <InvoicePrintModal isOpen={!!preview} onClose={() => setPreview(null)} invoiceData={preview}
          onDone={(d) => d?.id && markDownloaded(d.id, { by: user?.id }).then(() => load())} />

        {loading && !data && <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-blue-400" /></div>}
      </div>
    </div>
  );
}

