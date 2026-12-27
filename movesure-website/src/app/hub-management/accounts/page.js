'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookUser, ScrollText, History, ArrowRight,
  Truck, Wallet, Package, Users, Loader2, ClipboardList, ClipboardCheck,
} from 'lucide-react';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { transportersApi, challanAccountsApi, hubApi, transportLedgersApi } from '@/components/hub-management/accounts/api';
import { formatINR } from '@/components/hub-management/accounts/helpers';

const DAILY_CARDS = [
  {
    id: 'drivers', name: 'Truck Bhada', icon: Truck, color: 'from-blue-500 to-indigo-600',
    description: 'What you owe each driver, per trip.',
    path: '/hub-management/accounts/drivers',
  },
  {
    id: 'labour', name: 'Labour Kharcha', icon: Users, color: 'from-cyan-500 to-blue-600',
    description: 'What you owe your loading labour, itemized per trip.',
    path: '/hub-management/accounts/labour',
  },
  {
    id: 'transport-challans', name: 'Hub Challans', icon: ClipboardCheck, color: 'from-emerald-500 to-teal-600',
    description: 'Truck unload: har bilty Crossing / Godown / Short / Nahi aaya, phir Complete.',
    path: '/hub-management/accounts/transport-challans',
  },
  {
    id: 'challans', name: 'Challan Hisab', icon: ClipboardList, color: 'from-indigo-500 to-violet-600',
    description: 'Truck bhada, loading, unloading aur bacha — har challan ka.',
    path: '/hub-management/accounts/challans',
  },
  {
    id: 'transporters', name: 'Transport Khata', icon: Truck, color: 'from-emerald-500 to-teal-600',
    description: 'Bill a transporter, collect from them, or give an advance.',
    path: '/hub-management/accounts/transporters',
  },
  {
    id: 'delivery', name: 'Kanpur Delivery', icon: Package, color: 'from-purple-500 to-pink-600',
    description: 'Income & expense by GR number.',
    path: '/hub-management/accounts/delivery',
  },
  {
    id: 'cash-register', name: 'Cash Manager (Galla)', icon: Wallet, color: 'from-amber-500 to-orange-600',
    description: 'Day-by-day view of everything that touched your cash box.',
    path: '/hub-management/accounts/cash-register',
  },
];

const ADVANCED_CARDS = [
  {
    id: 'ledgers', name: 'Ledger Master', icon: BookUser, color: 'from-emerald-500 to-teal-600',
    description: 'Create banks, expense types, or any other ledger.',
    path: '/hub-management/accounts/ledgers',
  },
  {
    id: 'vouchers', name: 'Day Book', icon: ScrollText, color: 'from-amber-500 to-orange-600',
    description: 'Every voucher created by the screens above.',
    path: '/hub-management/accounts/vouchers',
  },
  {
    id: 'audit-log', name: 'Audit Log', icon: History, color: 'from-black to-slate-700',
    description: 'See who changed what, and when.',
    path: '/hub-management/accounts/audit-log',
  },
];

function Card({ card, router }) {
  const Icon = card.icon;
  return (
    <button
      onClick={() => router.push(card.path)}
      className="group text-left bg-white rounded-xl border-2 border-gray-100 hover:border-gray-200 shadow-sm hover:shadow-lg transition-all duration-200 p-5"
    >
      <div className="flex items-start justify-between">
        <div className={`bg-gradient-to-br ${card.color} p-3 rounded-xl shadow-md`}>
          <Icon className="w-6 h-6 text-white" />
        </div>
        <ArrowRight className="w-5 h-5 text-black group-hover:translate-x-1 transition-all" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-black">{card.name}</h3>
      <p className="mt-1 text-sm text-black">{card.description}</p>
      {card.stat && <p className="mt-2 text-sm font-bold text-indigo-800">{card.stat}</p>}
    </button>
  );
}

export default function AccountsOverviewPage() {
  const router = useRouter();
  const { branchId, isAllBranches } = useBranch();

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    if (!branchId) { setSummaryLoading(false); return; }
    try {
      setSummaryLoading(true);
      // The overview is exactly where "All Branches" is most useful — omit
      // branch_id entirely (not the user's own branch) so an owner sees the
      // real total across every branch, matching Ledger Master's pattern.
      const res = await transportersApi.summary({ branch_id: isAllBranches ? undefined : branchId });
      setSummary(res.data);
    } catch (err) {
      console.error('Failed to load transporter summary:', err);
    } finally {
      setSummaryLoading(false);
    }
  }, [branchId, isAllBranches]);

  useEffect(() => { loadSummary(); }, [loadSummary]);

  // Hub card: godown / short / nahi aaya + challans not completed (last 30 days)
  const [hubStat, setHubStat] = useState('');
  useEffect(() => {
    const d = new Date(); d.setDate(d.getDate() - 30);
    const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    Promise.all([
      hubApi.godown({}),
      transportLedgersApi.challans({ from_date: from, branch_id: isAllBranches ? undefined : branchId || undefined, page: 1, page_size: 200 }),
    ]).then(([g, ch]) => {
      const c = g.data?.counts || {};
      const pending = (ch.data?.rows || []).filter((r) => !r.completion?.is_completed).length;
      setHubStat(`Godown ${c.in_godown || 0} · Short ${c.short || 0} · Nahi aaya ${c.not_received || 0} · Challans pending ${pending}`);
    }).catch(() => setHubStat(''));
  }, [branchId, isAllBranches]);

  // Challan Hisab card: challans this week + how many still need an entry
  const [challanStat, setChallanStat] = useState('');
  useEffect(() => {
    const d = new Date(); d.setDate(d.getDate() - 6);
    const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const params = { from_date: from, branch_id: isAllBranches ? undefined : branchId || undefined, limit: 300 };
    Promise.all([challanAccountsApi.list(params), challanAccountsApi.list({ ...params, only_missing: 'true' })])
      .then(([all, miss]) => {
        const ok = (r) => r.is_dispatched && r.is_received_at_hub;
        setChallanStat(`${(all.data || []).filter(ok).length} challans is hafte · ${(miss.data || []).filter(ok).length} pending`);
      })
      .catch(() => setChallanStat(''));
  }, [branchId, isAllBranches]);

  return (
    <div className="px-6 py-8 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-black">Accounting</h1>
        <p className="text-sm text-black mt-1">
          All your accounts and transactions in one place.
        </p>
      </div>

      {/* Headline stat: how much every transporter collectively owes you, right now */}
      <button
        onClick={() => router.push('/hub-management/accounts/transporters')}
        className="w-full text-left mb-8 bg-white rounded-2xl border-2 border-gray-100 hover:border-emerald-200 shadow-sm hover:shadow-md transition-all p-5 flex items-center gap-6 flex-wrap"
      >
        {summaryLoading ? (
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
        ) : summary ? (
          <>
            <div>
              <p className="text-[10px] font-semibold text-black uppercase tracking-wide">Transport PF — Total Outstanding</p>
              <p className="text-2xl font-bold text-emerald-700">₹{formatINR(summary.totals?.total_they_owe_you)}</p>
            </div>
            <div className="text-sm text-black">
              Payable (Cr): <span className="font-semibold text-rose-700">₹{formatINR(summary.totals?.total_you_owe_them)}</span>
            </div>
            <div className="text-sm text-black">
              Net: <span className="font-semibold text-black">₹{formatINR(summary.totals?.net)}</span>
            </div>
            <span className="text-xs text-black">across {summary.totals?.transporter_count ?? 0} transporter(s)</span>
          </>
        ) : (
          <span className="text-sm text-black">No transporter data yet — click to get started.</span>
        )}
      </button>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mb-8">
        {DAILY_CARDS.map((card) => <Card key={card.id} card={card.id === 'challans' ? { ...card, stat: challanStat } : card.id === 'transport-challans' ? { ...card, stat: hubStat } : card} router={router} />)}
      </div>

      <p className="text-xs font-semibold text-black uppercase tracking-wide mb-3">Advanced</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {ADVANCED_CARDS.map((card) => <Card key={card.id} card={card} router={router} />)}
      </div>
    </div>
  );
}
