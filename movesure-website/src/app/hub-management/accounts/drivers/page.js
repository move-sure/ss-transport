'use client';

import { useState } from 'react';
import { useAuth } from '@/app/utils/auth';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { Loader2, Truck, PlusCircle, ArrowUpCircle } from 'lucide-react';
import { driversApi } from '@/components/hub-management/accounts/api';
import { customAlert } from '@/components/common/alert-system';
import { inr } from '@/components/hub-management/accounts/helpers';
import PartyMasterDetail from '@/components/hub-management/accounts/PartyMasterDetail';
import BhadaModal from '@/components/hub-management/accounts/BhadaModal';
import MoneyModal from '@/components/hub-management/accounts/MoneyModal';

const ADD_FIELDS = [
  { key: 'name', label: 'Driver ka naam', required: true, placeholder: 'e.g. Ramu Driver (UP78 XX 1234)' },
  { key: 'phone', label: 'Phone (optional)' },
];

const BTN = 'inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-bold shadow-sm';

export default function TruckBhadaPage() {
  const { user } = useAuth();
  const { branchId, isAllBranches } = useBranch();
  // A driver account is always tied to one branch, even when "All Branches" is picked.
  const effectiveBranchId = isAllBranches ? user?.branch_id : branchId;
  const [showBhada, setShowBhada] = useState(false);
  const [showPay, setShowPay] = useState(false);

  if (!user) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>;
  }

  return (
    <PartyMasterDetail
      icon={Truck}
      title="Truck Bhada"
      subtitle="Har trip ka bhada jodo, phir driver ko paisa do"
      partyLabel="Driver"
      addFields={ADD_FIELDS}
      listFn={driversApi.list}
      createFn={driversApi.create}
      detailFn={driversApi.get}
      branchId={effectiveBranchId}
      userId={user.id}
      entryLabels={{ dr: 'Lena +', cr: 'Bhada' }}
    >
      {({ detail, refreshDetail }) => (
        <>
          <button onClick={() => setShowBhada(true)} className={`${BTN} bg-blue-600 hover:bg-blue-700 text-white`}>
            <PlusCircle className="h-5 w-5" /> Bhada jodo
          </button>
          <button onClick={() => setShowPay(true)} className={`${BTN} bg-rose-600 hover:bg-rose-700 text-white`}>
            <ArrowUpCircle className="h-5 w-5" /> Paisa Diya
          </button>

          <BhadaModal
            isOpen={showBhada}
            onClose={() => setShowBhada(false)}
            driverName={detail.ledger?.name}
            onSubmit={async (payload) => {
              await driversApi.addBhada(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowBhada(false);
              customAlert(`Bhada ₹${inr(payload.amount)} jod diya`, 'success');
              refreshDetail();
            }}
          />

          <MoneyModal
            isOpen={showPay}
            onClose={() => setShowPay(false)}
            kind="diya"
            partyName={detail.ledger?.name}
            balance={detail.balance}
            bills={detail.bills}
            branchId={effectiveBranchId}
            onSubmit={async (payload) => {
              await driversApi.pay(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowPay(false);
              customAlert(`₹${inr(payload.amount)} diya — saved`, 'success');
              refreshDetail();
            }}
          />
        </>
      )}
    </PartyMasterDetail>
  );
}
