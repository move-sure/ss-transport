'use client';

import { useState } from 'react';
import { useAuth } from '@/app/utils/auth';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { Loader2, Users, PlusCircle, ArrowUpCircle, Printer } from 'lucide-react';
import { labourApi } from '@/components/hub-management/accounts/api';
import { customAlert } from '@/components/common/alert-system';
import { inr } from '@/components/hub-management/accounts/helpers';
import PartyMasterDetail from '@/components/hub-management/accounts/PartyMasterDetail';
import { canEditAdvanced } from '@/components/hub-management/accounts/LedgerEditModal';
import AddLabourExpenseModal from '@/components/hub-management/accounts/AddLabourExpenseModal';
import MoneyModal from '@/components/hub-management/accounts/MoneyModal';
import LabourLedgerPrintModal from '@/components/hub-management/accounts/LabourLedgerPrintModal';

const ADD_FIELDS = [
  { key: 'name', label: 'Labour ka naam', required: true, placeholder: 'e.g. Suresh Loader' },
];

const BTN = 'inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-bold shadow-sm';

export default function LabourKharchaPage() {
  const { user } = useAuth();
  const { branchId, isAllBranches } = useBranch();
  // A labour account is always tied to one branch, even when "All Branches" is picked.
  const effectiveBranchId = isAllBranches ? user?.branch_id : branchId;
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [showPrint, setShowPrint] = useState(false);

  if (!user) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>;
  }

  return (
    <PartyMasterDetail
      icon={Users}
      title="Labour Kharcha"
      subtitle="Kaam jodo (unloading, crossing…), phir labour ko paisa do"
      partyLabel="Labour"
      addFields={ADD_FIELDS}
      listFn={labourApi.list}
      createFn={labourApi.create}
      detailFn={labourApi.get}
      branchId={effectiveBranchId}
      userId={user.id}
      canAdvanced={canEditAdvanced(user)}
      entryLabels={{ dr: 'Lena +', cr: 'Kaam' }}
    >
      {({ detail, refreshDetail }) => (
        <>
          <button onClick={() => setShowAddExpense(true)} className={`${BTN} bg-blue-600 hover:bg-blue-700 text-white`}>
            <PlusCircle className="h-5 w-5" /> Kaam jodo
          </button>
          <button onClick={() => setShowPay(true)} className={`${BTN} bg-rose-600 hover:bg-rose-700 text-white`}>
            <ArrowUpCircle className="h-5 w-5" /> Paisa Diya
          </button>
          <button onClick={() => setShowPrint(true)} className={`${BTN} bg-white border-2 border-gray-300 hover:bg-gray-50 text-black`}>
            <Printer className="h-5 w-5" /> Print
          </button>

          <LabourLedgerPrintModal open={showPrint} onClose={() => setShowPrint(false)} detail={detail} />

          <AddLabourExpenseModal
            isOpen={showAddExpense}
            onClose={() => setShowAddExpense(false)}
            subtitle={`Save karne par ${detail.ledger?.name} ka "Dena hai" badh jayega.`}
            ledgerId={detail.ledger?.id}
            labourName={detail.ledger?.name}
            onSubmit={async (payload) => {
              await labourApi.addExpense(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowAddExpense(false);
              customAlert('Kaam jod diya', 'success');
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
              await labourApi.pay(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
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
