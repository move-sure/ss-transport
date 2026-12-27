'use client';

import { useState } from 'react';
import { useAuth } from '@/app/utils/auth';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { Loader2, Truck, PlusCircle, ArrowUpCircle, Printer } from 'lucide-react';
import { driversApi, ledgerApi } from '@/components/hub-management/accounts/api';
import { customAlert } from '@/components/common/alert-system';
import { inr } from '@/components/hub-management/accounts/helpers';
import PartyMasterDetail from '@/components/hub-management/accounts/PartyMasterDetail';
import { canEditAdvanced } from '@/components/hub-management/accounts/LedgerEditModal';
import BhadaModal from '@/components/hub-management/accounts/BhadaModal';
import MoneyModal from '@/components/hub-management/accounts/MoneyModal';
import DriverBhadaPrintModal, { prepareBhadaRows } from '@/components/hub-management/accounts/DriverBhadaPrintModal';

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
  const [showPrint, setShowPrint] = useState(false);
  const [printChallan, setPrintChallan] = useState('');
  const [editBhada, setEditBhada] = useState(null); // { voucherId, initial }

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
      canAdvanced={canEditAdvanced(user)}
      entryLabels={{ dr: 'Lena +', cr: 'Bhada' }}
      onEditEntry={(row, detail) => {
        // Bhada entries (bill on the Cr side) open the same Bhada form, pre-filled
        const isBhada = row.entry_type === 'cr' && row.voucher_type !== 'payment' && row.voucher_type !== 'receipt';
        if (!isBhada) return false;
        const r = prepareBhadaRows(detail).find((x) => x.voucher_id === row.voucher_id) || {};
        setEditBhada({
          voucherId: row.voucher_id,
          initial: {
            voucher_no: row.voucher_no, challan_no: r.challan || '', truck_number: r.truck || '',
            amount: row.amount, date: row.voucher_date, kanta: r.kanta, ss: r.ss, other: r.other,
            toll: r.toll, tax: r.tax, diesel: r.diesel, note: r.note || '',
          },
        });
        return true;
      }}
      onPrintBill={(b) => { setPrintChallan(b.metadata?.challan_no || b.reference_no || ''); setShowPrint(true); }}
    >
      {({ detail, refreshDetail }) => (
        <>
          <button onClick={() => setShowBhada(true)} className={`${BTN} bg-blue-600 hover:bg-blue-700 text-white`}>
            <PlusCircle className="h-5 w-5" /> Bhada jodo
          </button>
          <button onClick={() => setShowPay(true)} className={`${BTN} bg-rose-600 hover:bg-rose-700 text-white`}>
            <ArrowUpCircle className="h-5 w-5" /> Paisa Diya
          </button>
          <button onClick={() => { setPrintChallan(''); setShowPrint(true); }} className={`${BTN} bg-white border-2 border-gray-300 hover:bg-gray-50 text-black`}>
            <Printer className="h-5 w-5" /> Print bill
          </button>

          <DriverBhadaPrintModal open={showPrint} onClose={() => setShowPrint(false)} detail={detail} initialChallan={printChallan} />

          <BhadaModal
            isOpen={!!editBhada}
            initial={editBhada?.initial}
            onClose={() => setEditBhada(null)}
            driverName={detail.ledger?.name}
            ledgerId={detail.ledger?.id}
            onSubmit={async (payload) => {
              await driversApi.updateBhada(detail.ledger.id, editBhada.voucherId, { branch_id: effectiveBranchId, ...payload, updated_by: user.id, created_by: user.id });
              setEditBhada(null);
              customAlert(`Bhada update ho gaya — ₹${inr(payload.amount)}`, 'success');
              refreshDetail();
            }}
            onDelete={async () => {
              await ledgerApi.vouchers.cancel(editBhada.voucherId, { cancelled_by: user.id, reason: 'Galat entry (bhada)' });
              setEditBhada(null);
              customAlert('Bhada entry delete ho gayi', 'success');
              refreshDetail();
            }}
          />

          <BhadaModal
            isOpen={showBhada}
            onClose={() => setShowBhada(false)}
            driverName={detail.ledger?.name}
            ledgerId={detail.ledger?.id}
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
