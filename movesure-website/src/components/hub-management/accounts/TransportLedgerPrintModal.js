'use client';

import { useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { X, Printer, Download, Loader2 } from 'lucide-react';

/*
 * Transport ledger print (landscape A4) from GET /api/ledger/transporters/{id}:
 *  - header: transport name, GSTIN, phone, address, period
 *  - summary boxes: opening, total lena (Dr), total dena (Cr), closing
 *  - statement: date, voucher, entry type, bill ref, details, Dr / Cr, running balance
 *  - bill-wise summary: PF bills (lena) and payable bills (dena) with paid / balance / status
 * Filters: date range (with opening balance), bills: all / open only.
 */

const n = (v) => parseFloat(v) || 0;
const fmt = (v) => (n(v) ? n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const fmt0 = (v) => n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (d) => {
  if (!d) return '';
  const [y, m, day] = String(d).slice(0, 10).split('-');
  return `${day}-${m}-${y}`;
};
const clean = (t) => String(t ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\n]/g, '');
// + = Dr (transport owes us / lena), - = Cr (we owe / dena)
const balText = (v) => (Math.abs(v) < 0.005 ? 'Nil' : `${fmt0(Math.abs(v))} ${v > 0 ? 'Dr' : 'Cr'}`);
const balWords = (v) => (Math.abs(v) < 0.005 ? 'Hisab barabar (settled)' : v > 0 ? 'Transport owes us (Lena hai)' : 'We owe the transport (Dena hai)');

function entryType(s) {
  if (s.voucher_type === 'receipt') return 'Payment received';
  if (s.voucher_type === 'payment') return 'Payment given';
  if (s.bill_allocation_type === 'new_ref' || s.voucher_type === 'sales' || s.voucher_type === 'purchase') {
    return s.entry_type === 'dr' ? 'PF bill (lena)' : 'Payable bill (dena)';
  }
  return s.entry_type === 'dr' ? 'Debit entry' : 'Credit entry';
}

export function prepareTransportRows(detail) {
  const bills = Object.fromEntries((detail?.bills || []).map((b) => [b.id, b]));
  return (detail?.statement || []).map((s) => {
    const bill = bills[s.bill_reference_id];
    const src = s.source || {};
    const mode = src.payment_mode ? String(src.payment_mode).toUpperCase() : '';
    return {
      ...s,
      date: s.voucher_date,
      type: entryType(s),
      billRef: bill?.reference_no || src.reference_no || '',
      dr: s.entry_type === 'dr' ? n(s.amount) : 0,
      cr: s.entry_type === 'cr' ? n(s.amount) : 0,
      mode,
      runBal: (s.running_balance_type === 'cr' ? -1 : 1) * n(s.running_balance),
    };
  });
}

export function buildTransportLedgerPdf({ detail, rows, from = '', to = '', openOnly = false }) {
  const doc = new jsPDF('landscape', 'mm', 'a4');
  const W = 297; const H = 210; const M = 8;
  const led = detail?.ledger || {};

  let opening = 0;
  if (from) {
    const before = rows.filter((r) => r.date < from);
    if (before.length) opening = before[before.length - 1].runBal;
    else {
      const ob = n(detail?.balance?.opening_balance ?? led.opening_balance);
      opening = (String(detail?.balance?.opening_balance_type ?? led.opening_balance_type) === 'cr' ? -1 : 1) * ob;
    }
  }
  let list = rows;
  if (from) list = list.filter((r) => r.date >= from);
  if (to) list = list.filter((r) => r.date <= to);

  const tot = { dr: 0, cr: 0 };
  const body = list.map((r) => {
    tot.dr += r.dr; tot.cr += r.cr;
    const details = [r.narration, r.mode && `Mode: ${r.mode}`].filter(Boolean).join('\n');
    return [dmy(r.date), r.voucher_no || '', r.type, clean(r.billRef), clean(details), fmt(r.dr), fmt(r.cr), balText(r.runBal)];
  });
  const closing = list.length ? list[list.length - 1].runBal : opening;
  const period = from || to ? `${from ? dmy(from) : 'Start'} to ${to ? dmy(to) : 'Today'}` : 'All entries';

  const header = (page) => {
    doc.setTextColor(0, 0, 0);
    if (page === 1) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
      doc.text('S. S. TRANSPORT CORPORATION', W / 2, 12, { align: 'center' });
      doc.setFontSize(11);
      doc.text('TRANSPORT LEDGER (KHATA)', W / 2, 18.5, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      doc.text(`Printed: ${dmy(new Date().toISOString())} ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, W - M, 12, { align: 'right' });
      doc.setLineWidth(0.4); doc.line(M, 21.5, W - M, 21.5);

      doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
      doc.text(doc.splitTextToSize(clean(led.name || ''), W / 2)[0], M, 28);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      const line2 = [led.gstin && `GSTIN: ${led.gstin}`, led.pan && `PAN: ${led.pan}`, led.phone && `Phone: ${led.phone}`].filter(Boolean).join('    ');
      if (line2) doc.text(clean(line2), M, 33.5);
      if (led.address) doc.text(doc.splitTextToSize(clean(led.address), W / 2)[0], M, 38);
      doc.setFont('helvetica', 'bold');
      doc.text(`Period: ${period}`, W - M, 28, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.text(balWords(closing), W - M, 33.5, { align: 'right' });

      const boxes = [
        ['Opening balance', balText(opening)],
        ['Total Dr (bills / given)', fmt0(tot.dr)],
        ['Total Cr (received / their bills)', fmt0(tot.cr)],
        ['Closing balance', balText(closing)],
      ];
      const gap = 3;
      const bw = (W - 2 * M - gap * 3) / 4;
      boxes.forEach(([label, value], i) => {
        const x = M + i * (bw + gap);
        const last = i === 3;
        doc.setDrawColor(0); doc.setLineWidth(last ? 0.6 : 0.25);
        if (last) { doc.setFillColor(240, 240, 240); doc.rect(x, 41, bw, 12, 'FD'); } else doc.rect(x, 41, bw, 12);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text(label, x + 2.5, 45);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(value, x + bw - 2.5, 51, { align: 'right' });
      });
    } else {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
      doc.text(`TRANSPORT LEDGER - ${clean(led.name || '')} (continued)`, M, 9);
      doc.setFont('helvetica', 'normal');
      doc.text(period, W - M, 9, { align: 'right' });
    }
  };

  const line = { lineColor: [0, 0, 0], textColor: [0, 0, 0], fillColor: [255, 255, 255] };
  const columnStyles = {
    0: { cellWidth: 19 }, 1: { cellWidth: 18 }, 2: { cellWidth: 30, fontStyle: 'bold' }, 3: { cellWidth: 30 },
    4: { cellWidth: 'auto' }, 5: { cellWidth: 26, halign: 'right' }, 6: { cellWidth: 26, halign: 'right' }, 7: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
  };
  const openingRow = from ? [[{ content: `Opening balance as on ${dmy(from)}`, colSpan: 7, styles: { fontStyle: 'bold', halign: 'right' } }, balText(opening)]] : [];

  autoTable(doc, {
    startY: 57,
    head: [['Date', 'Voucher', 'Entry', 'Bill / Ref', 'Details', 'Debit (Dr)', 'Credit (Cr)', 'Balance']],
    body: [...openingRow, ...body],
    foot: [['TOTAL', '', '', '', '', fmt0(tot.dr), fmt0(tot.cr), balText(closing)]],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: { ...line, fontSize: 8, cellPadding: 1.3, lineWidth: 0.15, valign: 'middle', overflow: 'linebreak' },
    headStyles: { ...line, fontStyle: 'bold', halign: 'center', lineWidth: 0.25, fillColor: [230, 230, 230] },
    footStyles: { ...line, fontStyle: 'bold', lineWidth: 0.25, fillColor: [230, 230, 230] },
    columnStyles,
    rowPageBreak: 'avoid',
    margin: { left: M, right: M, top: 13, bottom: 11 },
    didParseCell: (d) => { if (d.section === 'foot' && columnStyles[d.column.index]?.halign) d.cell.styles.halign = columnStyles[d.column.index].halign; },
    didDrawPage: (d) => header(d.pageNumber),
  });
  if (!list.length) { doc.setFontSize(9); doc.text('No entries for this period.', M, doc.lastAutoTable.finalY + 6); }

  // bill-wise summary
  const bills = (detail?.bills || []).filter((b) => !b.is_void && (!openOnly || !b.is_settled)
    && (!from || (b.reference_date || '') >= from) && (!to || (b.reference_date || '') <= to));
  if (bills.length) {
    let y = doc.lastAutoTable.finalY + 8;
    if (y > H - 35) { doc.addPage(); header(doc.getNumberOfPages()); y = 17; }
    const start = doc.getNumberOfPages();
    const st = { lenaAmt: 0, lenaBal: 0, denaAmt: 0, denaBal: 0 };
    const sBody = [...bills].sort((a, b) => String(a.reference_date).localeCompare(String(b.reference_date))).map((b) => {
      const lena = (b.direction || (b.entry_type === 'dr' ? 'receivable' : 'payable')) === 'receivable';
      const paid = n(b.bill_amount) - n(b.balance_amount);
      if (lena) { st.lenaAmt += n(b.bill_amount); st.lenaBal += n(b.balance_amount); } else { st.denaAmt += n(b.bill_amount); st.denaBal += n(b.balance_amount); }
      const overdue = !b.is_settled && b.due_date && b.due_date < new Date().toISOString().slice(0, 10);
      return [clean(b.reference_no), dmy(b.reference_date), lena ? 'PF bill (lena)' : 'Payable (dena)', dmy(b.due_date), fmt0(b.bill_amount), fmt(paid), fmt(b.balance_amount),
        b.is_settled ? 'SETTLED' : overdue ? 'OVERDUE' : paid > 0 ? 'PART PAID' : 'OPEN'];
    });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    doc.text(`BILL-WISE SUMMARY${openOnly ? ' (open bills only)' : ''}`, M, y - 1.8);
    autoTable(doc, {
      startY: y,
      head: [['Bill / Ref', 'Date', 'Type', 'Due', 'Bill amount', 'Paid', 'Balance', 'Status']],
      body: sBody,
      foot: [[{ content: `Lena: ${fmt0(st.lenaAmt)} (baaki ${fmt0(st.lenaBal)})   |   Dena: ${fmt0(st.denaAmt)} (baaki ${fmt0(st.denaBal)})`, colSpan: 8, styles: { halign: 'left' } }]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: { ...line, fontSize: 8, cellPadding: 1.3, lineWidth: 0.15 },
      headStyles: { ...line, fontStyle: 'bold', halign: 'center', lineWidth: 0.25, fillColor: [230, 230, 230] },
      footStyles: { ...line, fontStyle: 'bold', lineWidth: 0.25, fillColor: [230, 230, 230] },
      columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' }, 1: { cellWidth: 22, halign: 'center' }, 2: { cellWidth: 30 }, 3: { cellWidth: 22, halign: 'center' },
        4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' }, 7: { halign: 'center', fontStyle: 'bold', cellWidth: 24 } },
      margin: { left: M, right: M, top: 13, bottom: 11 },
      didDrawPage: () => { const p = doc.getCurrentPageInfo().pageNumber; if (p > start) header(p); },
    });
  }

  let fy = doc.lastAutoTable.finalY + 16;
  if (fy > H - 14) { doc.addPage(); header(doc.getNumberOfPages()); fy = 30; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.line(M, fy, M + 60, fy); doc.text('Transport signature / stamp', M, fy + 4.5);
  doc.line(W - M - 75, fy, W - M, fy); doc.text('For S. S. TRANSPORT CORPORATION', W - M, fy + 4.5, { align: 'right' });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.text('Dr = transport owes us (lena)   Cr = we owe the transport (dena)', M, H - 4);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 4, { align: 'right' });
  }
  return doc;
}

/** Preview with date range + open-bills filter, Print and Download. */
export default function TransportLedgerPrintModal({ open, onClose, detail }) {
  const rows = useMemo(() => prepareTransportRows(detail), [detail]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open || !detail) return undefined;
    let u = null;
    try {
      const doc = buildTransportLedgerPdf({ detail, rows, from, to, openOnly });
      u = URL.createObjectURL(doc.output('blob'));
      setUrl(u); setErr('');
    } catch (e) { setErr(e.message || 'Could not build PDF'); setUrl(null); }
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [open, detail, rows, from, to, openOnly]);

  if (!open) return null;

  const month = (offset) => {
    const d = new Date(); d.setMonth(d.getMonth() + offset, 1);
    const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    setFrom(f); setTo(`${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`);
  };
  const safeName = String(detail?.ledger?.name || 'transport').replace(/[^\w-]+/g, '_');
  const fileName = `Transport_Ledger_${safeName}${from ? `_${from}` : ''}${to ? `_to_${to}` : ''}.pdf`;
  const print = () => {
    if (!url) return;
    const f = document.createElement('iframe');
    f.style.display = 'none'; f.src = url;
    document.body.appendChild(f);
    f.onload = () => { f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
  };
  const download = () => { if (!url) return; const a = document.createElement('a'); a.href = url; a.download = fileName; a.click(); };

  const input = 'px-3 py-2 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-emerald-500';
  const chip = 'px-3 py-2 rounded-lg text-xs font-bold border border-gray-300 hover:bg-gray-50';
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white text-black rounded-2xl shadow-2xl w-full max-w-6xl h-[94vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-200">
          <div className="flex items-center gap-2 mr-auto">
            <div className="p-2 bg-emerald-100 rounded-lg"><Printer className="h-5 w-5 text-emerald-700" /></div>
            <div>
              <h3 className="text-base font-extrabold">Transport ledger — {detail?.ledger?.name}</h3>
              <p className="text-xs">Statement + bill-wise summary · landscape A4</p>
            </div>
          </div>
          <button onClick={() => month(0)} className={chip}>Is mahine</button>
          <button onClick={() => month(-1)} className={chip}>Pichhla mahina</button>
          <label className="text-xs font-semibold">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
          <label className="text-xs font-semibold">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
          <label className="inline-flex items-center gap-1.5 text-xs font-bold">
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="w-4 h-4 accent-emerald-600" /> Sirf baaki bills
          </label>
          {(from || to || openOnly) && <button onClick={() => { setFrom(''); setTo(''); setOpenOnly(false); }} className="text-xs font-bold hover:underline">Clear</button>}
          <button onClick={print} disabled={!url} className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-40">
            <Printer className="h-4 w-4" /> Print
          </button>
          <button onClick={download} disabled={!url} className="inline-flex items-center gap-1.5 px-4 py-2 bg-gray-900 text-white text-sm font-bold rounded-lg hover:bg-gray-800 disabled:opacity-40">
            <Download className="h-4 w-4" /> Download
          </button>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 bg-gray-100 rounded-b-2xl overflow-hidden flex items-center justify-center">
          {err ? <p className="text-sm text-red-600">{err}</p>
            : url ? <iframe src={url} title="Transport ledger PDF" className="w-full h-full" />
              : <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />}
        </div>
      </div>
    </div>
  );
}
