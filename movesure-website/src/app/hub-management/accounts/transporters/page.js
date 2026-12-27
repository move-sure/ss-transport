'use client';

import { useState } from 'react';
import { useAuth } from '@/app/utils/auth';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { Loader2, Truck, FilePlus2, FileMinus2, ArrowDownCircle, ArrowUpCircle, Printer } from 'lucide-react';
import { transportersApi } from '@/components/hub-management/accounts/api';
import { inr } from '@/components/hub-management/accounts/helpers';
import { customAlert } from '@/components/common/alert-system';
import PartyMasterDetail from '@/components/hub-management/accounts/PartyMasterDetail';
import { canEditAdvanced } from '@/components/hub-management/accounts/LedgerEditModal';
import AddChargeModal from '@/components/hub-management/accounts/AddChargeModal';
import MoneyModal from '@/components/hub-management/accounts/MoneyModal';
import TransportLedgerPrintModal from '@/components/hub-management/accounts/TransportLedgerPrintModal';

const ADD_FIELDS = [
  { key: 'name', label: 'Transport ka naam', required: true, placeholder: 'e.g. Kanpur Bahraich Forwarding' },
  { key: 'gstin', label: 'GSTIN (optional)' },
  { key: 'phone', label: 'Phone (optional)' },
];

// The backend derives bill_month / bill_year from the bill date.
const BILL_FIELDS = [
  { key: 'reference_no', label: 'Bill ka naam / no.', required: true, placeholder: 'e.g. AUG-2026' },
  { key: 'date', label: 'Bill date (khali = aaj)', type: 'date' },
  { key: 'due_date', label: 'Kab tak dena hai? (optional)', type: 'date' },
];

const PAYABLE_BILL_FIELDS = [
  { key: 'reference_no', label: 'Unka bill / invoice no.', required: true, placeholder: 'e.g. NIR-INV-204' },
  { key: 'date', label: 'Bill date (khali = aaj)', type: 'date' },
  { key: 'due_date', label: 'Kab tak dena hai? (optional)', type: 'date' },
];

const BTN = 'inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-bold shadow-sm';

export default function TransportPfCollectionPage() {
  const { user } = useAuth();
  const { branchId, isAllBranches } = useBranch();
  // A transporter account is always tied to one branch, even when "All Branches" is picked.
  const effectiveBranchId = isAllBranches ? user?.branch_id : branchId;
  const [showLenaBill, setShowLenaBill] = useState(false);
  const [showDenaBill, setShowDenaBill] = useState(false);
  const [showAaya, setShowAaya] = useState(false);
  const [showDiya, setShowDiya] = useState(false);
  const [showPrint, setShowPrint] = useState(false);

  if (!user) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>;
  }

  return (
    <PartyMasterDetail
      icon={Truck}
      title="Transport Khata"
      subtitle="PF bill banao, paisa aaya / diya likho"
      partyLabel="Transport"
      addFields={ADD_FIELDS}
      listFn={transportersApi.list}
      createFn={transportersApi.create}
      detailFn={transportersApi.get}
      branchId={effectiveBranchId}
      userId={user.id}
      canAdvanced={canEditAdvanced(user)}
      entryLabels={{ dr: 'PF bill (lena)', cr: 'Kaat bill (dena)' }}
    >
      {({ detail, refreshDetail }) => (
        <>
          <button onClick={() => setShowAaya(true)} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>
            <ArrowDownCircle className="h-5 w-5" /> Paisa Aaya
          </button>
          <button onClick={() => setShowDiya(true)} className={`${BTN} bg-rose-600 hover:bg-rose-700 text-white`}>
            <ArrowUpCircle className="h-5 w-5" /> Paisa Diya
          </button>
          <button onClick={() => setShowLenaBill(true)} className={`${BTN} bg-white border-2 border-blue-300 text-blue-800 hover:bg-blue-50`}
            title="PF bill — transport will owe us">
            <FilePlus2 className="h-5 w-5" /> Transport se lena
          </button>
          <button onClick={() => setShowDenaBill(true)} className={`${BTN} bg-white border-2 border-amber-300 text-amber-800 hover:bg-amber-50`}
            title="Their bill — we will owe the transport">
            <FileMinus2 className="h-5 w-5" /> Transport ko dena
          </button>
          <button onClick={() => setShowPrint(true)} className={`${BTN} bg-white border-2 border-gray-300 hover:bg-gray-50 text-black`}>
            <Printer className="h-5 w-5" /> Print ledger
          </button>

          <TransportLedgerPrintModal open={showPrint} onClose={() => setShowPrint(false)} detail={detail} />

          <AddChargeModal
            isOpen={showLenaBill}
            onClose={() => setShowLenaBill(false)}
            title="Transport se lena (PF bill)"
            subtitle={`${detail.ledger?.name} ka "Lena hai" itna badh jayega.`}
            fields={BILL_FIELDS}
            submitLabel="Bill banao"
            onSubmit={async (payload) => {
              await transportersApi.raiseBill(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowLenaBill(false);
              customAlert(`PF bill ₹${inr(payload.amount)} ban gaya`, 'success');
              refreshDetail();
            }}
          />

          <AddChargeModal
            isOpen={showDenaBill}
            onClose={() => setShowDenaBill(false)}
            title="Transport ko dena (unka bill)"
            subtitle={`${detail.ledger?.name} ka "Dena hai" itna badh jayega. Baad mein "Paisa Diya" se clear karo.`}
            fields={PAYABLE_BILL_FIELDS}
            submitLabel="Bill jodo"
            onSubmit={async (payload) => {
              await transportersApi.raisePayableBill(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowDenaBill(false);
              customAlert(`Dena bill ₹${inr(payload.amount)} jod diya`, 'success');
              refreshDetail();
            }}
          />

          <MoneyModal
            isOpen={showAaya}
            onClose={() => setShowAaya(false)}
            kind="aaya"
            partyName={detail.ledger?.name}
            balance={detail.balance}
            bills={detail.bills}
            branchId={effectiveBranchId}
            onSubmit={async (payload) => {
              await transportersApi.collect(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowAaya(false);
              customAlert(`₹${inr(payload.amount)} aaya — saved`, 'success');
              refreshDetail();
            }}
          />

          <MoneyModal
            isOpen={showDiya}
            onClose={() => setShowDiya(false)}
            kind="diya"
            partyName={detail.ledger?.name}
            balance={detail.balance}
            bills={detail.bills}
            branchId={effectiveBranchId}
            onSubmit={async (payload) => {
              await transportersApi.give(detail.ledger.id, { branch_id: effectiveBranchId, ...payload, created_by: user.id });
              setShowDiya(false);
              customAlert(`₹${inr(payload.amount)} diya — saved`, 'success');
              refreshDetail();
            }}
          />
        </>
      )}
    </PartyMasterDetail>
  );
}
