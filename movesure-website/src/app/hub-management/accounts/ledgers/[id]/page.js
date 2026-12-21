'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Loader2, AlertCircle, ArrowLeft, History, Plus, Pencil, Ban, CheckCircle2, RefreshCw,
  Phone, Mail, MapPin, FileText, ArrowDownLeft, ArrowUpRight, Scale, Landmark, CalendarDays,
} from 'lucide-react';
import { useAuth } from '@/app/utils/auth';
import supabase from '@/app/utils/supabase';
import { customAlert } from '@/components/common/alert-system';
import { ledgerApi } from '@/components/hub-management/accounts/api';
import { formatINR, formatDate, OWES_LABEL, flattenGroups, NATURE_BADGE } from '@/components/hub-management/accounts/helpers';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import StatementView from '@/components/hub-management/accounts/StatementView';
import BillsTable from '@/components/hub-management/accounts/BillsTable';
import LedgerEntryModal from '@/components/hub-management/accounts/LedgerEntryModal';
import LedgerFormModal from '@/components/hub-management/accounts/LedgerFormModal';

export default function LedgerDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const { branchId, isAllBranches, branches } = useBranch();
  const [showEntry, setShowEntry] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [statementKey, setStatementKey] = useState(0); // bump to reload the statement

  const [ledger, setLedger] = useState(null);
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [flatGroups, setFlatGroups] = useState([]);
  const [cities, setCities] = useState([]);
  const [toggling, setToggling] = useState(false);

  const [tab, setTab] = useState('statement'); // 'statement' | 'bills' | 'details'
  const [billsSubTab, setBillsSubTab] = useState('outstanding'); // 'outstanding' | 'all'
  const [bills, setBills] = useState([]);
  const [billsLoading, setBillsLoading] = useState(false);

  const loadedOnce = useRef(false); // full-page spinner only on the first load
  const load = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setError(null);
      const [ledgerRes, balanceRes] = await Promise.all([
        ledgerApi.ledgers.get(id),
        ledgerApi.ledgers.balance(id),
      ]);
      setLedger(ledgerRes.data);
      setBalance(balanceRes.data);
      loadedOnce.current = true;
    } catch (err) {
      setError(err.message || 'Failed to load ledger');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { if (id) load(); }, [id, load]);

  // groups + cities: shown in the details card and needed by the Edit form
  useEffect(() => {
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
  }, []);

  const loadBills = useCallback(async () => {
    if (!id) return;
    try {
      setBillsLoading(true);
      const res = await ledgerApi.bills.list({
        ledger_id: id,
        is_settled: billsSubTab === 'outstanding' ? false : undefined,
      });
      setBills(res.data || []);
    } catch {
      setBills([]);
    } finally {
      setBillsLoading(false);
    }
  }, [id, billsSubTab]);

  useEffect(() => {
    if (tab === 'bills') loadBills();
  }, [tab, loadBills]);

  const group = useMemo(() => flatGroups.find((g) => g.id === ledger?.group_id), [flatGroups, ledger]);
  const groupPath = useMemo(() => {
    const byId = new Map(flatGroups.map((g) => [g.id, g]));
    const names = [];
    let g = byId.get(ledger?.group_id);
    while (g && names.length < 10) { names.unshift(g.name); g = g.parent_group_id ? byId.get(g.parent_group_id) : null; }
    return names.join(' › ');
  }, [flatGroups, ledger]);
  const cityName = cities.find((c) => c.id === ledger?.city_id)?.city_name;

  const refreshAll = () => { load(); setStatementKey((k) => k + 1); if (tab === 'bills') loadBills(); };

  const handleEditSubmit = async (payload) => {
    await ledgerApi.ledgers.update(id, payload);
    customAlert('Ledger updated', 'success');
    setShowEdit(false);
    refreshAll();
  };

  const toggleActive = async () => {
    const verb = ledger.is_active ? 'Deactivate' : 'Activate';
    if (!window.confirm(`${verb} ledger "${ledger.name}"?`)) return;
    try {
      setToggling(true);
      if (ledger.is_active) await ledgerApi.ledgers.deactivate(id, { updated_by: user?.id });
      else await ledgerApi.ledgers.activate(id, { updated_by: user?.id });
      customAlert(`Ledger ${verb.toLowerCase()}d`, 'success');
      load();
    } catch (err) {
      customAlert(err.message || 'Action failed', 'error');
    } finally {
      setToggling(false);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>;
  }

  if (error || !ledger) {
    return (
      <div className="w-full px-6 py-6">
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error || 'Ledger not found'}
        </div>
      </div>
    );
  }

  const isDr = balance?.balance_type === 'dr';
  const opening = Number(ledger.opening_balance) || 0;

  return (
    <div className="w-full px-4 sm:px-6 py-5 text-black">
      <button onClick={() => router.push('/hub-management/accounts/ledgers')} className="flex items-center gap-1.5 text-sm font-semibold hover:underline mb-3">
        <ArrowLeft className="w-4 h-4" /> Back to Ledger Master
      </button>

      {/* Header */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 mb-5">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-3xl font-extrabold">{ledger.name}</h1>
              {ledger.is_active
                ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800"><CheckCircle2 className="w-3.5 h-3.5" /> Active</span>
                : <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2.5 py-0.5 text-xs font-bold"><Ban className="w-3.5 h-3.5" /> Inactive</span>}
              {ledger.is_bill_wise && <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-800">Bill-wise</span>}
              {group && <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${NATURE_BADGE[group.nature] || 'bg-gray-50 border-gray-200'}`}>{group.name}</span>}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5"><FileText className="w-4 h-4" /> {ledger.gstin ? `GSTIN ${ledger.gstin}` : 'No GSTIN'}</span>
              {ledger.pan && <span>PAN {ledger.pan}</span>}
              {ledger.phone && <span className="inline-flex items-center gap-1.5"><Phone className="w-4 h-4" /> {ledger.phone}</span>}
              {ledger.email && <span className="inline-flex items-center gap-1.5"><Mail className="w-4 h-4" /> {ledger.email}</span>}
              {(ledger.address || cityName) && <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" /> {[ledger.address, cityName].filter(Boolean).join(', ')}</span>}
              {ledger.branch_name && <span className="inline-flex items-center gap-1.5"><Landmark className="w-4 h-4" /> {ledger.branch_name}</span>}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {ledger.is_active && (
              <button onClick={() => setShowEntry(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-700 shadow-sm">
                <Plus className="w-4 h-4" /> Add Entry (Dr/Cr)
              </button>
            )}
            <button onClick={() => setShowEdit(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 shadow-sm">
              <Pencil className="w-4 h-4" /> Edit Ledger
            </button>
            <button onClick={refreshAll} title="Refresh"
              className="inline-flex items-center gap-2 px-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-semibold hover:bg-gray-50">
              <RefreshCw className="w-4 h-4" />
            </button>
            <button onClick={() => router.push(`/hub-management/accounts/audit-log?entity_type=ledger&entity_id=${id}`)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-semibold hover:bg-gray-50">
              <History className="w-4 h-4" /> History
            </button>
            <button onClick={toggleActive} disabled={toggling}
              className={`inline-flex items-center gap-2 px-4 py-2.5 bg-white border rounded-xl text-sm font-semibold disabled:opacity-50 ${ledger.is_active ? 'border-rose-300 text-rose-700 hover:bg-rose-50' : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'}`}>
              {toggling ? <Loader2 className="w-4 h-4 animate-spin" /> : ledger.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              {ledger.is_active ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        </div>
      </div>

      {/* Balance cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className={`rounded-2xl p-5 text-white shadow-md bg-gradient-to-br ${isDr ? 'from-emerald-500 to-teal-600' : 'from-rose-500 to-pink-600'}`}>
          <p className="text-xs font-bold uppercase tracking-wide opacity-90 flex items-center gap-1.5"><Scale className="w-4 h-4" /> Current balance</p>
          <p className="text-3xl font-extrabold mt-1">₹{formatINR(balance?.balance)}</p>
          <p className="text-sm font-semibold">{OWES_LABEL[balance?.balance_type] || ''} {isDr ? '· receivable / asset' : balance?.balance_type ? '· payable / liability' : ''}</p>
        </div>
        <BalanceCard icon={ArrowDownLeft} label="Total Debit (Dr)" value={balance?.total_dr} cls="text-emerald-700" />
        <BalanceCard icon={ArrowUpRight} label="Total Credit (Cr)" value={balance?.total_cr} cls="text-rose-700" />
        <BalanceCard icon={CalendarDays} label="Opening balance" value={opening}
          suffix={opening ? String(ledger.opening_balance_type || 'dr').toUpperCase() : ''}
          sub={ledger.opening_balance_date ? `as on ${formatDate(ledger.opening_balance_date)}` : ''} />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-gray-300">
        <TabBtn active={tab === 'statement'} onClick={() => setTab('statement')}>Statement</TabBtn>
        {ledger.is_bill_wise && <TabBtn active={tab === 'bills'} onClick={() => setTab('bills')}>Bills</TabBtn>}
        <TabBtn active={tab === 'details'} onClick={() => setTab('details')}>Details</TabBtn>
      </div>

      {tab === 'statement' && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs mb-3">Every row has <b>Edit / Cancel</b> to correct a wrong entry. Use <b>Add Entry (Dr/Cr)</b> above for a new one.</p>
          <StatementView key={statementKey} ledgerId={id} userId={user?.id}
            exportMeta={{ name: ledger.name, subtitle: groupPath || group?.name || '', gstin: ledger.gstin || '' }}
            onChanged={() => { load(); setStatementKey((k) => k + 1); }} />
        </div>
      )}

      {tab === 'bills' && ledger.is_bill_wise && (
        <div>
          <div className="flex gap-1 mb-3">
            {[['outstanding', 'Outstanding'], ['all', 'All Bills']].map(([k, l]) => (
              <button key={k} onClick={() => setBillsSubTab(k)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold ${billsSubTab === k ? 'bg-emerald-600 text-white' : 'bg-gray-100'}`}>{l}</button>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
            <BillsTable bills={bills} loading={billsLoading} />
          </div>
        </div>
      )}

      {tab === 'details' && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">Ledger details</h2>
            <button onClick={() => setShowEdit(true)} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700">
              <Pencil className="w-4 h-4" /> Edit
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 text-sm">
            <Detail label="Name" value={ledger.name} />
            <Detail label="Group" value={groupPath || group?.name} />
            <Detail label="Branch" value={ledger.branch_name || branches.find((b) => b.id === ledger.branch_id)?.branch_name} />
            <Detail label="Bill-wise" value={ledger.is_bill_wise ? 'Yes' : 'No'} />
            <Detail label="Opening balance" value={opening ? `₹${formatINR(opening)} ${String(ledger.opening_balance_type || 'dr').toUpperCase()}` : 'Nil'} />
            <Detail label="Opening date" value={ledger.opening_balance_date ? formatDate(ledger.opening_balance_date) : ''} />
            <Detail label="Credit period" value={ledger.credit_period_days ? `${ledger.credit_period_days} days` : ''} />
            <Detail label="Credit limit" value={ledger.credit_limit ? `₹${formatINR(ledger.credit_limit)}` : ''} />
            <Detail label="GSTIN" value={ledger.gstin} />
            <Detail label="PAN" value={ledger.pan} />
            <Detail label="Phone" value={ledger.phone} />
            <Detail label="Email" value={ledger.email} />
            <Detail label="City" value={cityName} />
            <div className="sm:col-span-2 lg:col-span-3"><Detail label="Address" value={ledger.address} /></div>
          </div>
        </div>
      )}

      <LedgerEntryModal
        isOpen={showEntry}
        ledger={ledger}
        userId={user?.id}
        onClose={() => setShowEntry(false)}
        onDone={() => {
          setShowEntry(false);
          customAlert('Entry saved', 'success');
          load();
          setStatementKey((k) => k + 1);
        }}
      />

      <LedgerFormModal
        isOpen={showEdit}
        onClose={() => setShowEdit(false)}
        initialData={ledger}
        flatGroups={flatGroups}
        cities={cities}
        branchId={ledger.branch_id || (isAllBranches ? user?.branch_id : branchId)}
        branches={branches}
        onSubmit={handleEditSubmit}
      />
    </div>
  );
}

function TabBtn({ active, onClick, children }) {
  return (
    <button onClick={onClick}
      className={`px-5 py-3 text-sm font-bold border-b-2 -mb-px ${active ? 'border-emerald-600 text-emerald-700' : 'border-transparent hover:border-gray-300'}`}>
      {children}
    </button>
  );
}

function BalanceCard({ icon: Icon, label, value, cls = '', suffix = '', sub = '' }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
      <p className="text-xs font-bold uppercase tracking-wide flex items-center gap-1.5"><Icon className="w-4 h-4" /> {label}</p>
      <p className={`text-2xl font-extrabold mt-1 ${cls}`}>₹{formatINR(value)} {suffix && <span className="text-base">{suffix}</span>}</p>
      {sub && <p className="text-xs mt-0.5">{sub}</p>}
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide">{label}</p>
      <p className="font-semibold mt-0.5 break-words">{value || '—'}</p>
    </div>
  );
}
