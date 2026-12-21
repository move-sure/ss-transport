'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/utils/auth';
import supabase from '@/app/utils/supabase';
import {
  Loader2, AlertCircle, Plus, Search, BookUser, ChevronLeft, ChevronRight, Ban, CheckCircle2,
  Eye, Pencil, PlusCircle, RefreshCw, X, ArrowDownLeft, ArrowUpRight, Scale, Phone, MapPin,
} from 'lucide-react';
import { ledgerApi } from '@/components/hub-management/accounts/api';
import { flattenGroups, formatINR, NATURE_BADGE } from '@/components/hub-management/accounts/helpers';
import { customAlert } from '@/components/common/alert-system';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import LedgerFormModal from '@/components/hub-management/accounts/LedgerFormModal';
import LedgerEntryModal from '@/components/hub-management/accounts/LedgerEntryModal';

const SIDE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'dr', label: 'Debit (Dr)' },
  { id: 'cr', label: 'Credit (Cr)' },
  { id: 'zero', label: 'Nil balance' },
];

export default function LedgerMasterPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { branchId, isAllBranches, branches } = useBranch();
  const [mounted, setMounted] = useState(false);

  const [rows, setRows] = useState([]);
  const [balances, setBalances] = useState({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [status, setStatus] = useState('active'); // active | inactive | all
  const [side, setSide] = useState('all');
  const [sort, setSort] = useState('name');
  const [flatGroups, setFlatGroups] = useState([]);
  const [cities, setCities] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLedger, setEditingLedger] = useState(null);
  const [entryLedger, setEntryLedger] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => setMounted(true), []);

  // search the server 350 ms after typing stops
  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setSearch(searchInput.trim()); }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!mounted) return;
    (async () => {
      try {
        const [groupsRes, citiesRes] = await Promise.all([
          ledgerApi.groups.tree({ is_active: true }),
          supabase.from('cities').select('id, city_name').order('city_name'),
        ]);
        setFlatGroups(flattenGroups(groupsRes.data || []));
        setCities(citiesRes.data || []);
      } catch (err) {
        console.error('Failed loading groups/cities', err);
      }
    })();
  }, [mounted]);

  const load = useCallback(async () => {
    if (!branchId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await ledgerApi.ledgers.list({
        // "All Branches": no branch_id, the backend returns every branch (rows carry branch_name)
        branch_id: isAllBranches ? undefined : branchId,
        group_id: groupFilter || undefined,
        search: search || undefined,
        is_active: status === 'all' ? undefined : status === 'active',
        page,
        page_size: pageSize,
      });
      const list = res.data?.rows || [];
      setRows(list);
      setTotal(res.data?.total || 0);

      const balanceEntries = await Promise.all(
        list.map((l) => ledgerApi.ledgers.balance(l.id).then((r) => [l.id, r.data]).catch(() => [l.id, null]))
      );
      setBalances(Object.fromEntries(balanceEntries));
    } catch (err) {
      setError(err.message || 'Failed to load ledgers');
    } finally {
      setLoading(false);
    }
  }, [branchId, isAllBranches, groupFilter, search, status, page, pageSize]);

  useEffect(() => {
    if (mounted && branchId) load();
  }, [mounted, branchId, load]);

  // ?edit=<ledger id> (e.g. from a Party Ledger's Settings tab) opens that ledger's edit form
  useEffect(() => {
    if (!mounted) return;
    const editId = new URLSearchParams(window.location.search).get('edit');
    if (!editId) return;
    ledgerApi.ledgers.get(editId)
      .then((res) => { if (res.data) { setEditingLedger(res.data); setModalOpen(true); } })
      .catch(() => {});
  }, [mounted]);

  const groupById = useMemo(() => new Map(flatGroups.map((g) => [g.id, g])), [flatGroups]);
  const cityById = useMemo(() => new Map(cities.map((c) => [c.id, c.city_name])), [cities]);

  // side filter + sort run on the loaded page
  const shown = useMemo(() => {
    const amt = (l) => Number(balances[l.id]?.balance) || 0;
    const sideOf = (l) => (amt(l) === 0 ? 'zero' : balances[l.id]?.balance_type);
    const list = rows.filter((l) => side === 'all' || sideOf(l) === side);
    const signed = (l) => (balances[l.id]?.balance_type === 'cr' ? -amt(l) : amt(l));
    return [...list].sort((a, b) => {
      if (sort === 'balance_desc') return amt(b) - amt(a);
      if (sort === 'dr_first') return signed(b) - signed(a);
      if (sort === 'cr_first') return signed(a) - signed(b);
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [rows, balances, side, sort]);

  const totals = useMemo(() => shown.reduce((t, l) => {
    const b = balances[l.id];
    const n = Number(b?.balance) || 0;
    if (b?.balance_type === 'dr') t.dr += n; else if (b?.balance_type === 'cr') t.cr += n;
    return t;
  }, { dr: 0, cr: 0 }), [shown, balances]);

  const openAdd = () => { setEditingLedger(null); setModalOpen(true); };
  const openEdit = (ledger) => { setEditingLedger(ledger); setModalOpen(true); };
  const openLedger = (l) => router.push(`/hub-management/accounts/ledgers/${l.id}`);

  const handleSubmit = async (payload) => {
    if (editingLedger) {
      await ledgerApi.ledgers.update(editingLedger.id, payload);
      customAlert('Ledger updated', 'success');
    } else {
      await ledgerApi.ledgers.create({ ...payload, created_by: user?.id });
      customAlert('Ledger created', 'success');
    }
    setModalOpen(false);
    load();
  };

  const handleToggleActive = async (ledger) => {
    const verb = ledger.is_active ? 'Deactivate' : 'Activate';
    if (!window.confirm(`${verb} ledger "${ledger.name}"?`)) return;
    try {
      setBusyId(ledger.id);
      if (ledger.is_active) await ledgerApi.ledgers.deactivate(ledger.id, { updated_by: user?.id });
      else await ledgerApi.ledgers.activate(ledger.id, { updated_by: user?.id });
      customAlert(`Ledger ${verb.toLowerCase()}d`, 'success');
      load();
    } catch (err) {
      customAlert(err.message || 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const cols = isAllBranches ? 11 : 10;
  const filtersOn = !!(searchInput || groupFilter || side !== 'all' || status !== 'active');

  if (!mounted || !user) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>;
  }

  return (
    <div className="w-full px-4 sm:px-6 py-5 text-black">
      {/* Header */}
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-3 rounded-xl shadow-md">
            <BookUser className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Ledger Master</h1>
            <p className="text-sm">Parties, bank, cash, income and expense ledgers · click a ledger to open its statement</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} disabled={loading} title="Refresh"
            className="inline-flex items-center gap-2 px-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-semibold hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button onClick={openAdd} className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-700 shadow-sm">
            <Plus className="h-4 w-4" /> New Ledger
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <StatCard icon={BookUser} tone="slate" label="Ledgers" value={total} sub={`${shown.length} shown on this page`} />
        <StatCard icon={ArrowDownLeft} tone="emerald" label="Debit balances (Dr)" value={`₹${formatINR(totals.dr)}`} sub="receivable / assets · this page" />
        <StatCard icon={ArrowUpRight} tone="rose" label="Credit balances (Cr)" value={`₹${formatINR(totals.cr)}`} sub="payable / liabilities · this page" />
        <StatCard icon={Scale} tone={totals.dr >= totals.cr ? 'emerald' : 'rose'} label="Net"
          value={`₹${formatINR(Math.abs(totals.dr - totals.cr))} ${totals.dr >= totals.cr ? 'Dr' : 'Cr'}`} sub="Dr − Cr · this page" />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-3 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" />
          <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search ledger name…"
            className="w-full pl-9 pr-9 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500" />
          {searchInput && <button onClick={() => setSearchInput('')} className="absolute right-3 top-1/2 -translate-y-1/2"><X className="w-4 h-4" /></button>}
        </div>
        <select value={groupFilter} onChange={(e) => { setPage(1); setGroupFilter(e.target.value); }}
          className="px-3 py-2.5 border border-gray-300 rounded-xl text-sm bg-white min-w-[200px]">
          <option value="">All groups</option>
          {flatGroups.map((g) => <option key={g.id} value={g.id}>{'— '.repeat(g.depth || 0)}{g.name}</option>)}
        </select>
        <div className="flex rounded-xl border border-gray-300 bg-gray-50 p-1 text-xs font-semibold">
          {SIDE_FILTERS.map((f) => (
            <button key={f.id} onClick={() => setSide(f.id)}
              className={`px-3 py-1.5 rounded-lg ${side === f.id ? 'bg-emerald-600 text-white shadow-sm' : 'hover:bg-white'}`}>{f.label}</button>
          ))}
        </div>
        <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} className="px-3 py-2.5 border border-gray-300 rounded-xl text-sm bg-white">
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="all">Active + inactive</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="px-3 py-2.5 border border-gray-300 rounded-xl text-sm bg-white">
          <option value="name">Sort: Name A–Z</option>
          <option value="balance_desc">Sort: Biggest balance</option>
          <option value="dr_first">Sort: Highest Dr first</option>
          <option value="cr_first">Sort: Highest Cr first</option>
        </select>
        {filtersOn && (
          <button onClick={() => { setSearchInput(''); setGroupFilter(''); setSide('all'); setStatus('active'); setPage(1); }}
            className="text-xs font-semibold text-blue-700 hover:underline">Clear filters</button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-auto max-h-[calc(100vh-430px)] min-h-[300px]">
          <table className="w-full text-sm">
            <thead className="bg-gray-100 text-xs uppercase tracking-wide sticky top-0 z-10">
              <tr>
                <th className="text-left px-4 py-3 font-bold w-12">#</th>
                <th className="text-left px-4 py-3 font-bold">Ledger</th>
                {isAllBranches && <th className="text-left px-4 py-3 font-bold">Branch</th>}
                <th className="text-left px-4 py-3 font-bold">Group</th>
                <th className="text-left px-4 py-3 font-bold">GSTIN</th>
                <th className="text-right px-4 py-3 font-bold">Opening</th>
                <th className="text-right px-4 py-3 font-bold">Debit (Dr)</th>
                <th className="text-right px-4 py-3 font-bold">Credit (Cr)</th>
                <th className="text-center px-4 py-3 font-bold">Status</th>
                <th className="text-center px-4 py-3 font-bold" colSpan={2}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && rows.length === 0 && (
                <tr><td colSpan={cols} className="text-center py-14"><Loader2 className="w-7 h-7 mx-auto text-emerald-600 animate-spin" /></td></tr>
              )}
              {!loading && shown.length === 0 && (
                <tr><td colSpan={cols} className="text-center py-14 font-medium">No ledgers found{filtersOn ? ' for these filters' : ''}</td></tr>
              )}
              {shown.map((l, idx) => {
                const bal = balances[l.id];
                const amt = Number(bal?.balance) || 0;
                const group = groupById.get(l.group_id);
                const city = cityById.get(l.city_id);
                return (
                  <tr key={l.id} onClick={() => openLedger(l)} className={`cursor-pointer hover:bg-emerald-50/50 ${!l.is_active ? 'bg-gray-50' : ''}`}>
                    <td className="px-4 py-3 font-medium">{(page - 1) * pageSize + idx + 1}</td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-base text-emerald-800">{l.name}</p>
                      <p className="flex flex-wrap items-center gap-x-3 text-xs mt-0.5">
                        {l.phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" />{l.phone}</span>}
                        {city && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{city}</span>}
                        {l.is_bill_wise && <span className="rounded bg-blue-100 text-blue-800 px-1.5 font-semibold">Bill-wise</span>}
                      </p>
                    </td>
                    {isAllBranches && <td className="px-4 py-3">{l.branch_name || '-'}</td>}
                    <td className="px-4 py-3">
                      {group ? (
                        <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${NATURE_BADGE[group.nature] || 'bg-gray-50 border-gray-200'}`}>{group.name}</span>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{l.gstin || '-'}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {Number(l.opening_balance) ? `₹${formatINR(l.opening_balance)} ${String(l.opening_balance_type || 'dr').toUpperCase()}` : '-'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-bold text-emerald-700">
                      {bal?.balance_type === 'dr' && amt ? `₹${formatINR(amt)}` : ''}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-bold text-rose-700">
                      {bal?.balance_type === 'cr' && amt ? `₹${formatINR(amt)}` : ''}
                      {bal && !amt && <span className="font-medium text-black">Nil</span>}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {l.is_active
                        ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800"><CheckCircle2 className="w-3.5 h-3.5" /> Active</span>
                        : <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold"><Ban className="w-3.5 h-3.5" /> Inactive</span>}
                    </td>
                    <td className="px-2 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <IconBtn title="Open statement" onClick={() => openLedger(l)} cls="text-emerald-700 border-emerald-200 hover:bg-emerald-50"><Eye className="w-4 h-4" /> View</IconBtn>
                        <IconBtn title="Edit ledger details" onClick={() => openEdit(l)} cls="text-blue-700 border-blue-200 hover:bg-blue-50"><Pencil className="w-4 h-4" /> Edit</IconBtn>
                        {l.is_active && (
                          <IconBtn title="Add a Dr / Cr entry" onClick={() => setEntryLedger(l)} cls="text-violet-700 border-violet-200 hover:bg-violet-50"><PlusCircle className="w-4 h-4" /> Entry</IconBtn>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-3 pr-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => handleToggleActive(l)} disabled={busyId === l.id}
                        className={`text-xs font-semibold hover:underline disabled:opacity-50 ${l.is_active ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {busyId === l.id ? <Loader2 className="w-4 h-4 animate-spin inline" /> : l.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {shown.length > 0 && (
              <tfoot className="bg-gray-100 font-bold sticky bottom-0">
                <tr>
                  <td className="px-4 py-3" colSpan={isAllBranches ? 6 : 5}>Total ({shown.length} ledgers on this page)</td>
                  <td className="px-4 py-3 text-right text-emerald-700 whitespace-nowrap">₹{formatINR(totals.dr)}</td>
                  <td className="px-4 py-3 text-right text-rose-700 whitespace-nowrap">₹{formatINR(totals.cr)}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-2 px-4 py-3 border-t border-gray-200 text-sm">
          <span className="font-medium">Page {page} of {totalPages} · {total} ledgers</span>
          <div className="flex items-center gap-2">
            <select value={pageSize} onChange={(e) => { setPage(1); setPageSize(Number(e.target.value)); }} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white">
              {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n} / page</option>)}
            </select>
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border border-gray-300 disabled:opacity-40 hover:bg-gray-50"><ChevronLeft className="w-4 h-4" /></button>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border border-gray-300 disabled:opacity-40 hover:bg-gray-50"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>

      <LedgerFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        initialData={editingLedger}
        flatGroups={flatGroups}
        cities={cities}
        branchId={isAllBranches ? user?.branch_id : branchId}
        branches={branches}
        onSubmit={handleSubmit}
      />

      <LedgerEntryModal
        isOpen={!!entryLedger}
        ledger={entryLedger}
        userId={user?.id}
        onClose={() => setEntryLedger(null)}
        onDone={() => { setEntryLedger(null); customAlert('Entry saved', 'success'); load(); }}
      />
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub, tone }) {
  const tones = {
    slate: 'from-slate-600 to-slate-800', emerald: 'from-emerald-500 to-teal-600', rose: 'from-rose-500 to-pink-600',
  };
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 flex items-center gap-4">
      <div className={`bg-gradient-to-br ${tones[tone] || tones.slate} p-3 rounded-xl text-white shadow`}><Icon className="w-6 h-6" /></div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
        <p className="text-xl font-extrabold truncate">{value}</p>
        {sub && <p className="text-xs">{sub}</p>}
      </div>
    </div>
  );
}

function IconBtn({ children, title, onClick, cls }) {
  return (
    <button title={title} onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold ${cls}`}>
      {children}
    </button>
  );
}
