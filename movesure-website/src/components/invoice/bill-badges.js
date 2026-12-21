'use client';

import Link from 'next/link';
import { CheckCircle, AlertCircle, MinusCircle, HelpCircle, Hourglass, Ban, ArrowRight } from 'lucide-react';
import { money, fmtDateTime } from './bilty-link-api';

export const BILL_STATUS = {
  BILLED:     { label: 'Billed',     cls: 'bg-green-100 text-green-700 border-green-200', icon: CheckCircle },
  PARTY_ONLY: { label: 'Party only', cls: 'bg-gray-100 text-black border-gray-200',   icon: MinusCircle },
  NO_BILL:    { label: 'No bill',    cls: 'bg-red-100 text-red-700 border-red-200',      icon: AlertCircle },
  BILL_CANCELLED: { label: 'Bill cancelled', cls: 'bg-orange-100 text-orange-800 border-orange-300', icon: Ban },
  NOT_FOUND:  { label: 'Not found',  cls: 'bg-amber-100 text-amber-700 border-amber-200', icon: HelpCircle },
};

export function BillStatusBadge({ status }) {
  const s = BILL_STATUS[status] || BILL_STATUS.NOT_FOUND;
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${s.cls}`}>
      <Icon className="h-3 w-3" /> {s.label}
    </span>
  );
}

// Bill number chip, opens the invoice
// hideDownload: the download state is shown in its own column (challan page)
export function BillChip({ bill, onRemove, hideDownload = false }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 pl-2 pr-1 py-0.5 text-[11px]">
      <Link href={`/invoice/${bill.id}`} className="font-mono font-semibold text-green-800 hover:underline">{bill.invoice_no}</Link>
      {bill.seller_name && <span className="text-green-800 truncate max-w-[110px]">{bill.seller_name.trim()}</span>}
      {bill.total_amount != null && <span className="font-semibold text-green-800">{money(bill.total_amount)}</span>}
      {!hideDownload && bill.is_downloaded !== undefined && (
        bill.is_downloaded
          ? <span title={bill.last_downloaded_at ? `Last: ${fmtDateTime(bill.last_downloaded_at)}` : ''} className="rounded-full bg-green-600 px-1.5 font-semibold text-white">⬇ Downloaded{bill.download_count > 1 ? ` (${bill.download_count}×)` : ''}</span>
          : <span className="rounded-full bg-gray-200 px-1.5 font-semibold text-black">Not downloaded</span>
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} title="Unlink" className="ml-0.5 rounded-full px-1 text-green-700 hover:bg-red-100 hover:text-red-600">✕</button>
      )}
    </span>
  );
}

// Bill moved off this bilty (lost / cancelled bilty): struck-through bill no, where it went and where it is now
export function CancelledBillChip({ bill }) {
  const now = bill.current_gr_no && bill.current_gr_no !== bill.moved_to_gr_no;
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2 py-1 text-[11px] text-black">
      <Ban className="h-3 w-3 text-orange-600" />
      <Link href={`/invoice/${bill.id}`} className="font-mono font-semibold line-through decoration-2 decoration-orange-600 hover:underline">{bill.invoice_no}</Link>
      <span className="font-semibold text-orange-800">bill cancelled</span>
      {bill.seller_name && <span>{bill.seller_name.trim()}</span>}
      {bill.linked_at && <span>· attached {fmtDateTime(bill.linked_at)}</span>}
      {bill.moved_to_gr_no && (
        <span className="inline-flex items-center gap-1">
          · <ArrowRight className="h-3 w-3" /> moved to <b>{bill.moved_to_gr_no}</b>{bill.moved_to_challan_no && <> (challan {bill.moved_to_challan_no}{bill.moved_to_station ? `, ${bill.moved_to_station}` : ''})</>}
        </span>
      )}
      {bill.moved_at && <span>on {fmtDateTime(bill.moved_at)}</span>}
      {now && <span className="rounded bg-green-100 px-1.5 font-semibold text-green-800">now on {bill.current_gr_no}{bill.current_challan_no ? ` · ch ${bill.current_challan_no}` : ''}</span>}
      {!bill.current_gr_no && bill.moved_to_gr_no && bill.moves_after != null && <span className="text-red-700">(later unlinked)</span>}
      {bill.moves_after > 1 && <span>· {bill.moves_after} moves</span>}
      {bill.reason && <span className="italic">· {bill.reason}</span>}
    </div>
  );
}

// ⬇ Downloaded (2×) / Not downloaded
export function DownloadBadge({ bill }) {
  if (bill.is_downloaded === undefined) return null;
  return bill.is_downloaded
    ? <span title={bill.last_downloaded_at ? `Last: ${fmtDateTime(bill.last_downloaded_at)}` : ''}
        className="inline-flex items-center rounded-full bg-green-600 px-2 py-0.5 text-[11px] font-semibold text-white whitespace-nowrap">
        ⬇ Downloaded{bill.download_count > 1 ? ` (${bill.download_count}×)` : ''}
      </span>
    : <span className="inline-flex items-center rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-black whitespace-nowrap">Not downloaded</span>;
}

export function AdvanceBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700 border border-purple-200">
      <Hourglass className="h-3 w-3" /> ADVANCE
    </span>
  );
}

export function ApiNotice({ res, onRetry }) {
  if (!res || res.ok) return null;
  return (
    <div className={`flex items-start gap-2 rounded-xl border p-4 text-sm ${res.notDeployed ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
      <span className="flex-1">{res.message}</span>
      {onRetry && <button onClick={onRetry} className="text-xs font-semibold underline">Retry</button>}
    </div>
  );
}
