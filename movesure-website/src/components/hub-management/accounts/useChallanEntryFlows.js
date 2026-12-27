'use client';

import { useState } from 'react';
import { driversApi, labourApi } from './api';
import { inr } from './helpers';
import { customAlert } from '@/components/common/alert-system';
import PartyChooserModal from './PartyChooserModal';
import BhadaModal from './BhadaModal';
import AddLabourExpenseModal from './AddLabourExpenseModal';
import MoneyModal from './MoneyModal';
import EditVoucherModal from './EditVoucherModal';

/**
 * Add / edit / pay entries straight from Challan Hisab, reusing the khata forms.
 *   startBhada(challanNo, hints)          → pick driver → Bhada jodo (challan preselected)
 *   startLabour(challanNo, 'load'|'unload'|null) → pick labour → Kaam jodo
 *   editTruck(entry, summary)             → Bhada badlo (same form, pre-filled)
 *   editLabour(entry)                     → existing correction form
 *   pay(entry, 'driver'|'labour')         → Paisa Diya with the entry's baaki
 * Render {modals} once in the page.
 */
const num = (text, re) => { const m = String(text || '').match(re); return m ? Number(String(m[1]).replace(/,/g, '')) || 0 : 0; };

export function useChallanEntryFlows({ user, branchId, onDone }) {
  const [chooser, setChooser] = useState(null);   // { kind, prefer, hints, challanNo, title }
  const [bhada, setBhada] = useState(null);       // { ledger, challanNo } | { ledger, edit: { voucherId, initial } }
  const [labour, setLabour] = useState(null);     // { ledger, challanNo }
  const [money, setMoney] = useState(null);       // { kind, detail, amount, note }
  const [editVoucherId, setEditVoucherId] = useState(null);

  const done = () => { onDone?.(); };

  const startBhada = (challanNo, hints = []) => setChooser({ kind: 'driver', hints, challanNo });
  const startLabour = (challanNo, prefer = null) => setChooser({
    kind: 'labour', prefer, challanNo,
    title: prefer === 'load' ? 'Loading labour chuno' : prefer === 'unload' ? 'Unloading labour chuno' : 'Labour chuno',
  });

  const editTruck = (entry, summary = {}) => {
    const nar = entry.narration || '';
    const bd = entry.breakdown || {};
    setBhada({
      ledger: { id: entry.ledger_id, name: entry.ledger_name },
      edit: {
        voucherId: entry.voucher_id,
        initial: {
          voucher_no: entry.voucher_no,
          challan_no: summary.challan_no || (nar.match(/Challan\s+([A-Za-z0-9-]+)/i)?.[1] || ''),
          truck_number: entry.truck_number || summary.truck_number || '',
          amount: entry.amount,
          date: entry.voucher_date,
          kanta: bd.kanta_parchi_weight || num(nar, /Kanta parchi weight\s*=\s*([\d,.]+)/i),
          ss: bd.ss_transport_weight || num(nar, /SS Transport ka weight\s*=\s*([\d,.]+)/i),
          other: bd.other_weight || num(nar, /Other weight\s*=\s*([\d,.]+)/i),
          toll: bd.toll || num(nar, /Toll\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i),
          tax: bd.sales_tax || num(nar, /Sales tax\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i),
          diesel: bd.advance_diesel || num(nar, /Advance diesel\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i),
          note: entry.note || (nar.match(/Note:\s*(.*)$/i)?.[1] || ''),
        },
      },
    });
  };

  const editLabour = (entry) => setEditVoucherId(entry.voucher_id);

  const pay = async (entry, kind) => {
    try {
      const res = await (kind === 'driver' ? driversApi.get(entry.ledger_id) : labourApi.get(entry.ledger_id));
      setMoney({ kind, detail: res.data, amount: entry.baaki, note: entry.voucher_no ? `${entry.voucher_no}` : '' });
    } catch (err) {
      customAlert(err.message || 'Ledger load nahi hua', 'error');
    }
  };

  const modals = (
    <>
      <PartyChooserModal
        isOpen={!!chooser}
        onClose={() => setChooser(null)}
        kind={chooser?.kind}
        prefer={chooser?.prefer}
        hints={chooser?.hints || []}
        title={chooser?.title}
        branchId={branchId}
        onPick={(ledger) => {
          const c = chooser;
          setChooser(null);
          if (c.kind === 'driver') setBhada({ ledger, challanNo: c.challanNo });
          else setLabour({ ledger, challanNo: c.challanNo });
        }}
      />

      <BhadaModal
        isOpen={!!bhada}
        onClose={() => setBhada(null)}
        driverName={bhada?.ledger?.name}
        ledgerId={bhada?.ledger?.id}
        initial={bhada?.edit?.initial || null}
        initialChallan={bhada?.edit ? '' : bhada?.challanNo || ''}
        onSubmit={async (payload) => {
          if (bhada.edit) {
            await driversApi.updateBhada(bhada.ledger.id, bhada.edit.voucherId, { branch_id: branchId, ...payload, updated_by: user.id, created_by: user.id });
            customAlert(`Bhada update ho gaya — ₹${inr(payload.amount)}`, 'success');
          } else {
            await driversApi.addBhada(bhada.ledger.id, { branch_id: branchId, ...payload, created_by: user.id });
            customAlert(`Bhada ₹${inr(payload.amount)} jod diya`, 'success');
          }
          setBhada(null);
          done();
        }}
      />

      <AddLabourExpenseModal
        isOpen={!!labour}
        onClose={() => setLabour(null)}
        ledgerId={labour?.ledger?.id}
        labourName={labour?.ledger?.name}
        initialChallan={labour?.challanNo || ''}
        onSubmit={async (payload) => {
          await labourApi.addExpense(labour.ledger.id, { branch_id: branchId, ...payload, created_by: user.id });
          customAlert('Kaam jod diya', 'success');
          setLabour(null);
          done();
        }}
      />

      <MoneyModal
        isOpen={!!money}
        onClose={() => setMoney(null)}
        kind="diya"
        partyName={money?.detail?.ledger?.name}
        balance={money?.detail?.balance}
        bills={money?.detail?.bills}
        branchId={branchId}
        initialAmount={money?.amount}
        onSubmit={async (payload) => {
          const id = money.detail.ledger.id;
          await (money.kind === 'driver' ? driversApi.pay(id, { branch_id: branchId, ...payload, created_by: user.id })
            : labourApi.pay(id, { branch_id: branchId, ...payload, created_by: user.id }));
          customAlert(`₹${inr(payload.amount)} diya — saved`, 'success');
          setMoney(null);
          done();
        }}
      />

      {editVoucherId && (
        <EditVoucherModal
          voucherId={editVoucherId}
          userId={user?.id}
          onClose={() => setEditVoucherId(null)}
          onDone={() => { setEditVoucherId(null); done(); }}
        />
      )}
    </>
  );

  return { startBhada, startLabour, editTruck, editLabour, pay, modals };
}
