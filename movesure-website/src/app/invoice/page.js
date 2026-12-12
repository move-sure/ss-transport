'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '../../components/dashboard/navbar';
import {
  FileText, Settings, PlusCircle, Loader2, RefreshCw, Eye, Search, X, CheckCircle, Clock,
  XCircle, ChevronLeft, ChevronRight, Pencil, Truck, Hourglass,
} from 'lucide-react';
import ChallansTab from '../../components/invoice/challans-tab';
import PendingBillsTab from '../../components/invoice/pending-bills-tab';
import { AdvanceBadge } from '../../components/invoice/bill-badges';

const API_BASE = 'https://api.movesure.io';

const STATUS_BADGE = {
  DRAFT:       { cls: 'bg-gray-100 text-black',   icon: Clock,         label: 'Draft' },
  SENT:        { cls: 'bg-blue-100 text-blue-700',   icon: CheckCircle,   label: 'Sent' },
  ACKNOWLEDGED:{ cls: 'bg-green-100 text-green-700', icon: CheckCircle,   label: 'Acknowledged' },
  CANCELLED:   { cls: 'bg-red-100 text-red-700',     icon: XCircle,       label: 'Cancelled' },
};
const PAY_BADGE = {
  UNPAID:  { cls: 'bg-orange-100 text-orange-700', label: 'Unpaid' },
  PARTIAL: { cls: 'bg-yellow-100 text-yellow-700', label: 'Partial' },
  PAID:    { cls: 'bg-green-100 text-green-700',   label: 'Paid' },
  OVERDUE: { cls: 'bg-red-100 text-red-700',       label: 'Overdue' },
};

const TABS = [
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'challans', label: 'Challans', icon: Truck },
  { id: 'pending',  label: 'Pending bills', icon: Hourglass },
];

const PAGE_SIZE = 25;
const fmtDate = (d) => { try { return d ? new Date(d).toLocaleDateString('en-GB') : ''; } catch { return d || ''; } };
const fm = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function InvoicePage() {
  const router = useRouter();
  const [tab, setTab] = useState('invoices');
  const [tenants, setTenants] = useState([]);
  const [pendingCount, setPendingCount] = useState(null);

  // open a tab from the URL (?tab=challans) and keep it in the URL
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (TABS.some((x) => x.id === t)) setTab(t);
    fetch(`${API_BASE}/api/invoice/tenants`).then((r) => r.json()).then((j) => setTenants(j.data || [])).catch(() => {});
  }, []);
  const switchTab = (t) => {
    setTab(t);
    window.history.replaceState(null, '', t === 'invoices' ? '/invoice' : `/invoice?tab=${t}`);
  };

  return (
    <div className="min-h-screen bg-gray-50 text-black">
      <Navbar />

      <div className="w-full px-4 sm:px-6 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-black flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" /> Invoice Management
            </h1>
            <p className="text-xs text-black mt-0.5">Bills, the bilties they travel on, challan by challan</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => router.push('/invoice-setup')}
              className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-sm text-black hover:bg-gray-100 font-medium">
              <Settings className="h-4 w-4" /> Setup
            </button>
            <button onClick={() => router.push('/invoice/create')}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm">
              <PlusCircle className="h-4 w-4" /> Create Invoice
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {/* Tabs */}
          <div className="flex gap-1 px-3 pt-3 border-b border-gray-200">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => switchTab(id)}
                className={`flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-t-lg border-b-2 -mb-px transition-colors ${
                  tab === id ? 'border-blue-600 text-blue-700 bg-blue-50/60' : 'border-transparent text-black hover:text-black'}`}>
                <Icon className="h-4 w-4" /> {label}
                {id === 'pending' && pendingCount > 0 && (
                  <span className="ml-1 rounded-full bg-purple-100 px-1.5 text-[11px] font-bold text-purple-700">{pendingCount}</span>
                )}
              </button>
            ))}
          </div>

          {tab === 'invoices' && <InvoicesTab router={router} />}
          {tab === 'challans' && <ChallansTab />}
          {tab === 'pending' && <PendingBillsTab tenants={tenants} onCount={setPendingCount} />}
        </div>
      </div>
    </div>
  );
}

// Invoice list. Search + paging run on the server when it returns `total`; otherwise on the loaded rows.
function InvoicesTab({ router }) {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(null); // null = server does not page
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [payFilter, setPayFilter] = useState('');
  const [advanceOnly, setAdvanceOnly] = useState(false);
  const [page, setPage] = useState(1);

  // search the server 400ms after typing stops
  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [search]);

  // with the older backend all rows are loaded once, so changing page must not reload
  const serverPage = total !== null ? page : 1;
  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(serverPage), page_size: String(PAGE_SIZE) });
    if (query) params.set('search', query);
    if (statusFilter) params.set('status', statusFilter);
    if (payFilter) params.set('payment_status', payFilter);
    if (advanceOnly) params.set('is_advance', 'true');
    fetch(`${API_BASE}/api/invoice/list?${params}`)
      .then((r) => r.json())
      .then((j) => {
        if (typeof j.total === 'number') { setRows(j.data || []); setTotal(j.total); return null; }
        // older backend: no server paging, load a big page and filter here
        setTotal(null);
        const p2 = new URLSearchParams({ page_size: '500' });
        if (statusFilter) p2.set('status', statusFilter);
        if (payFilter) p2.set('payment_status', payFilter);
        return fetch(`${API_BASE}/api/invoice/list?${p2}`).then((r) => r.json()).then((j2) => setRows(Array.isArray(j2.data) ? j2.data : []));
      })
      .catch(() => { setRows([]); setTotal(null); })
      .finally(() => setLoading(false));
  }, [serverPage, query, statusFilter, payFilter, advanceOnly]);

  useEffect(() => { load(); }, [load]);

  const serverPaged = total !== null;
  const filtered = serverPaged ? rows : rows.filter((inv) => {
    if (advanceOnly && !inv.is_advance) return false;
    if (!query) return true;
    const q = query.toLowerCase();
    return [inv.invoice_no, inv.seller_name, inv.buyer_name, inv.gr_no, inv.pvt_marks, inv.challan_no, inv.buyer_gstin]
      .some((v) => (v || '').toLowerCase().includes(q));
  });
  const count = serverPaged ? total : filtered.length;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const paged = serverPaged ? rows : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50/50">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-black pointer-events-none" />
          <input
            className="w-full border border-gray-200 rounded-lg pl-8 pr-7 py-1.5 text-sm text-black placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-400"
            placeholder="Invoice, buyer, seller, marks, GR, challan, GSTIN…"
            value={search} onChange={(e) => setSearch(e.target.value)} />
          {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-black"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-black bg-white">
          <option value="">All Status</option><option value="DRAFT">Draft</option><option value="SENT">Sent</option>
          <option value="ACKNOWLEDGED">Acknowledged</option><option value="CANCELLED">Cancelled</option>
        </select>
        <select value={payFilter} onChange={(e) => { setPayFilter(e.target.value); setPage(1); }} className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-black bg-white">
          <option value="">All Payment</option><option value="UNPAID">Unpaid</option><option value="PARTIAL">Partial</option>
          <option value="PAID">Paid</option><option value="OVERDUE">Overdue</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs font-medium text-black cursor-pointer">
          <input type="checkbox" checked={advanceOnly} onChange={(e) => { setAdvanceOnly(e.target.checked); setPage(1); }} className="h-3.5 w-3.5" /> Advance only
        </label>
        <button onClick={load} disabled={loading} className="ml-auto p-1.5 hover:bg-gray-100 rounded-lg text-black">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <span className="text-xs text-black">{count} invoice{count !== 1 ? 's' : ''}</span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="h-8 w-8 text-blue-400 animate-spin" /></div>
      ) : paged.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-black">
          <FileText className="h-12 w-12 mb-3 text-gray-200" />
          <p className="text-sm font-medium">{query || statusFilter || payFilter || advanceOnly ? 'No results' : 'No invoices yet'}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Invoice No.', 'Date', 'Seller', 'Buyer', 'Pvt Marks', 'GR / Challan', 'Amount (₹)', 'Status', 'Payment', ''].map((h) => (
                  <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-black uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {paged.map((inv) => {
                const sb = STATUS_BADGE[inv.status] || STATUS_BADGE.DRAFT;
                const pb = PAY_BADGE[inv.payment_status] || PAY_BADGE.UNPAID;
                const SIcon = sb.icon;
                return (
                  <tr key={inv.id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono text-blue-700 font-semibold text-xs">{inv.invoice_no || '—'}</span>
                      {inv.is_advance && <span className="ml-1.5"><AdvanceBadge /></span>}
                    </td>
                    <td className="px-4 py-3 text-black whitespace-nowrap text-xs">{fmtDate(inv.invoice_date)}</td>
                    <td className="px-4 py-3 text-black font-medium whitespace-nowrap">{inv.seller_name || '—'}</td>
                    <td className="px-4 py-3 text-black whitespace-nowrap">{inv.buyer_name || '—'}</td>
                    <td className="px-4 py-3">
                      {inv.pvt_marks
                        ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 font-mono">{inv.pvt_marks}</span>
                        : <span className="text-black">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono whitespace-nowrap">
                      {inv.gr_no ? <span className="text-black font-semibold">{inv.gr_no}</span> : <span className="text-red-400 font-sans">no bilty</span>}
                      {inv.challan_no && (
                        <button onClick={() => router.push(`/invoice/challan/${encodeURIComponent(inv.challan_no)}`)} className="ml-1.5 text-blue-600 hover:underline">
                          ch {inv.challan_no}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-black tabular-nums whitespace-nowrap">₹{fm(inv.total_amount)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${sb.cls}`}><SIcon className="h-3 w-3" /> {sb.label}</span>
                    </td>
                    <td className="px-4 py-3"><span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${pb.cls}`}>{pb.label}</span></td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button onClick={() => router.push(`/invoice/${inv.id}`)} title="View" className="p-1.5 hover:bg-blue-100 rounded-lg text-blue-500"><Eye className="h-4 w-4" /></button>
                      <button onClick={() => router.push(`/invoice/create?id=${inv.id}`)} title="Edit" className="p-1.5 hover:bg-amber-100 rounded-lg text-amber-600"><Pencil className="h-4 w-4" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <span className="text-xs text-black">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, count)} of {count}</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 hover:bg-gray-100 rounded-lg disabled:opacity-40"><ChevronLeft className="h-4 w-4 text-black" /></button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              const pg = Math.max(1, Math.min(totalPages - 4, page - 2)) + i;
              return pg <= totalPages ? (
                <button key={pg} onClick={() => setPage(pg)} className={`h-7 w-7 rounded-lg text-xs font-medium ${pg === page ? 'bg-blue-600 text-white' : 'hover:bg-gray-100 text-black'}`}>{pg}</button>
              ) : null;
            })}
            <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-1.5 hover:bg-gray-100 rounded-lg disabled:opacity-40"><ChevronRight className="h-4 w-4 text-black" /></button>
          </div>
        </div>
      )}
    </>
  );
}
