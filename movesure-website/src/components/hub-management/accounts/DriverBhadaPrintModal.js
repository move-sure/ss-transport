'use client';

import { useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { X, Printer, Download, Loader2 } from 'lucide-react';

/*
 * Truck Bhada bill / ledger (landscape A4) from GET /api/ledger/drivers/{id}:
 *  - every entry: date, voucher, challan, truck, kanta weight, SS weight, toll, sales tax,
 *    bhada (Cr), paid (Dr), balance and notes
 *  - challan-wise summary from the bills
 * Filters: one challan (= a bill for that trip) or all, and a date range (with opening balance).
 * Weights / toll / sales tax come from metadata when the API keeps it, else from the narration
 * written by BhadaModal ("Kanta parchi weight = 21,640 kg | Toll = Rs.500 | …").
 */

const n = (v) => parseFloat(String(v ?? '').replace(/,/g, '')) || 0;
const fmt = (v) => (n(v) ? n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const fmt0 = (v) => n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kg = (v) => (n(v) ? n(v).toLocaleString('en-IN') : '');
const dmy = (d) => {
  if (!d) return '';
  const [y, m, day] = String(d).slice(0, 10).split('-');
  return `${day}-${m}-${y}`;
};
// jsPDF's built-in font has no rupee sign or smart punctuation
const clean = (t) => String(t ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\n]/g, '');
const balText = (v) => (Math.abs(v) < 0.005 ? 'Nil' : `${fmt0(Math.abs(v))} ${v > 0 ? 'Cr' : 'Dr'}`);

const grab = (text, re) => { const m = String(text || '').match(re); return m ? n(m[1]) : 0; };

/** Rows ready to print. Balance sign: + = we owe the driver (Cr), - = advance (Dr). */
export function prepareBhadaRows(detail) {
  const bills = detail?.bills || [];
  const billById = Object.fromEntries(bills.map((b) => [b.id, b]));
  return (detail?.statement || []).map((s) => {
    const src = s.source || {};
    const bill = billById[s.bill_reference_id];
    const meta = { ...(bill?.metadata || {}), ...(src.metadata || {}) };
    const nar = s.narration || '';
    const isCharge = s.entry_type === 'cr';
    const challan = src.challan_no || meta.challan_no || bill?.reference_no || (nar.match(/Challan\s+([A-Za-z0-9-]+)/i)?.[1] || '');
    const mode = src.payment_mode || (s.voucher_type === 'payment' ? 'payment' : '');
    // notes after the first "|" (BhadaModal format), minus the parts printed in their own columns
    const note = (nar.match(/Note:\s*(.*)$/i)?.[1] || (nar.includes('|') ? '' : nar)).trim();
    return {
      ...s,
      date: s.voucher_date,
      challan,
      truck: src.truck_number || meta.truck_number || '',
      kanta: isCharge ? n(meta.kanta_parchi_weight) || grab(nar, /Kanta parchi weight\s*=\s*([\d,.]+)/i) : 0,
      ss: isCharge ? n(meta.ss_transport_weight) || grab(nar, /SS Transport ka weight\s*=\s*([\d,.]+)/i) : 0,
      other: isCharge ? n(meta.other_weight) || grab(nar, /Other weight\s*=\s*([\d,.]+)/i) : 0,
      toll: isCharge ? n(meta.toll) || grab(nar, /Toll\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i) : 0,
      tax: isCharge ? n(meta.sales_tax) || grab(nar, /Sales tax\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i) : 0,
      diesel: isCharge ? n(meta.advance_diesel) || grab(nar, /Advance diesel\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i) : 0,
      note: meta.other_notes || note,
      cr: isCharge ? n(s.amount) : 0,
      dr: isCharge ? 0 : n(s.amount),
      mode: isCharge ? '' : String(mode).toUpperCase(),
      bank: src.bank_name || src.bank || '',
      runBal: (s.running_balance_type === 'dr' ? -1 : 1) * n(s.running_balance),
    };
  });
}

export function buildBhadaPdf({ detail, rows, challan = '', from = '', to = '' }) {
  const doc = new jsPDF('landscape', 'mm', 'a4');
  const W = 297;
  const H = 210;
  const M = 8;
  const name = detail?.ledger?.name || '';
  const phone = detail?.ledger?.phone || '';

  let opening = 0;
  let list = rows;
  if (challan) list = list.filter((r) => r.challan === challan);
  if (!challan && from) {
    const before = rows.filter((r) => r.date < from);
    if (before.length) opening = before[before.length - 1].runBal;
  }
  if (from) list = list.filter((r) => r.date >= from);
  if (to) list = list.filter((r) => r.date <= to);

  const tot = { kanta: 0, ss: 0, toll: 0, tax: 0, diesel: 0, cr: 0, dr: 0 };
  let bal = opening;
  const body = list.map((r) => {
    ['kanta', 'ss', 'toll', 'tax', 'diesel', 'cr', 'dr'].forEach((k) => { tot[k] += r[k]; });
    bal = challan ? bal + r.cr - r.dr : r.runBal;
    const notes = [r.note, r.other && `Other wt ${kg(r.other)} kg`, r.mode && `Mode: ${r.mode}${r.bank ? ` (${r.bank})` : ''}`].filter(Boolean).join('\n');
    return [
      dmy(r.date), r.voucher_no || '', r.challan, clean(r.truck),
      kg(r.kanta), kg(r.ss), fmt(r.toll), fmt(r.tax), fmt(r.diesel),
      fmt(r.cr), fmt(r.dr), balText(bal), clean(notes),
    ];
  });
  const closing = list.length ? bal : opening;
  const title = challan ? `TRUCK BHADA - CHALLAN ${challan}` : 'TRUCK BHADA LEDGER';
  const period = challan ? `Challan ${challan}` : from || to ? `${from ? dmy(from) : 'Start'} to ${to ? dmy(to) : 'Today'}` : 'All entries';
  const trucks = [...new Set(list.map((r) => r.truck).filter(Boolean))].join(', ');

  const header = (page) => {
    doc.setTextColor(0, 0, 0);
    if (page === 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('S. S. TRANSPORT CORPORATION', W / 2, 12, { align: 'center' });
      doc.setFontSize(11);
      doc.text(title, W / 2, 18.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`Printed: ${dmy(new Date().toISOString())} ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, W - M, 12, { align: 'right' });
      doc.setLineWidth(0.4);
      doc.line(M, 21.5, W - M, 21.5);

      // party block (left) + period (right)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(doc.splitTextToSize(`Driver / Truck owner: ${clean(name)}`, W / 2 + 20)[0], M, 28);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text([phone && `Phone: ${clean(phone)}`, trucks && `Truck: ${clean(trucks)}`].filter(Boolean).join('     ') || ' ', M, 33.5);
      doc.setFont('helvetica', 'bold');
      doc.text(`Period: ${period}`, W - M, 28, { align: 'right' });

      // summary boxes: their own full-width row, nothing overlaps
      const boxes = [
        ['Opening balance', balText(opening)],
        ['Total bhada (Cr)', fmt0(tot.cr)],
        ['Total paid (Dr)', fmt0(tot.dr)],
        [closing > 0 ? 'Balance - to pay' : 'Closing balance', balText(closing)],
      ];
      const gap = 3;
      const bw = (W - 2 * M - gap * (boxes.length - 1)) / boxes.length;
      boxes.forEach(([label, value], i) => {
        const x = M + i * (bw + gap);
        const last = i === boxes.length - 1;
        doc.setDrawColor(0); doc.setLineWidth(last ? 0.6 : 0.25);
        if (last) { doc.setFillColor(240, 240, 240); doc.rect(x, 37, bw, 12, 'FD'); } else doc.rect(x, 37, bw, 12);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
        doc.text(label, x + 2.5, 41);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
        doc.text(value, x + bw - 2.5, 47, { align: 'right' });
      });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`${title} - ${clean(name)} (continued)`, M, 9);
      doc.setFont('helvetica', 'normal');
      doc.text(period, W - M, 9, { align: 'right' });
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`Page ${page}`, W - M, H - 4, { align: 'right' });
    doc.text('Cr = we owe the driver (bhada)   Dr = paid / advance   Weights in kg', M, H - 4);
  };

  const line = { lineColor: [0, 0, 0], textColor: [0, 0, 0], fillColor: [255, 255, 255] };
  const columnStyles = {
    0: { cellWidth: 17 },
    1: { cellWidth: 15 },
    2: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
    3: { cellWidth: 22 },
    4: { cellWidth: 16, halign: 'right' },
    5: { cellWidth: 16, halign: 'right' },
    6: { cellWidth: 14, halign: 'right' },
    7: { cellWidth: 15, halign: 'right' },
    8: { cellWidth: 16, halign: 'right' },
    9: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
    10: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
    11: { cellWidth: 23, halign: 'right', fontStyle: 'bold' },
    12: { cellWidth: 'auto' },
  };
  const openingRow = (!challan && from) ? [[{ content: `Opening balance as on ${dmy(from)}`, colSpan: 11, styles: { fontStyle: 'bold', halign: 'right' } }, balText(opening), '']] : [];

  autoTable(doc, {
    startY: 53,
    head: [['Date', 'Voucher', 'Challan', 'Truck', 'Kanta Wt', 'SS Wt', 'Toll', 'Sales Tax', 'Adv Diesel', 'Bhada (Cr)', 'Paid (Dr)', 'Balance', 'Notes']],
    body: [...openingRow, ...body],
    foot: [['TOTAL', '', '', '', kg(tot.kanta), kg(tot.ss), fmt(tot.toll), fmt(tot.tax), fmt(tot.diesel), fmt0(tot.cr), fmt0(tot.dr), balText(closing), '']],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: { ...line, fontSize: 7.5, cellPadding: 1.1, lineWidth: 0.15, valign: 'middle', overflow: 'linebreak' },
    headStyles: { ...line, fontStyle: 'bold', fontSize: 7.5, halign: 'center', lineWidth: 0.25, fillColor: [235, 235, 235] },
    footStyles: { ...line, fontStyle: 'bold', fontSize: 7.5, lineWidth: 0.25, fillColor: [235, 235, 235] },
    columnStyles,
    rowPageBreak: 'avoid',
    margin: { left: M, right: M, top: 13, bottom: 9 },
    didParseCell: (d) => {
      if (d.section === 'foot' && columnStyles[d.column.index]?.halign) d.cell.styles.halign = columnStyles[d.column.index].halign;
    },
    didDrawPage: (d) => header(d.pageNumber),
  });
  if (!list.length) {
    doc.setFontSize(9);
    doc.text('No entries for this selection.', M, doc.lastAutoTable.finalY + 6);
  }

  // challan-wise summary from the bills (whole ledger / date range only)
  const bills = (detail?.bills || []).filter((b) => !b.is_void && (!challan || (b.metadata?.challan_no || b.reference_no) === challan)
    && (!from || (b.reference_date || '') >= from) && (!to || (b.reference_date || '') <= to));
  if (bills.length && !challan) {
    let y = doc.lastAutoTable.finalY + 7;
    if (y > H - 35) { doc.addPage(); header(doc.getNumberOfPages()); y = 15; }
    const start = doc.getNumberOfPages();
    const st = { amt: 0, paid: 0, bal: 0 };
    const sBody = [...bills].sort((a, b) => String(a.reference_date).localeCompare(String(b.reference_date)) || String(a.reference_no).localeCompare(String(b.reference_no), undefined, { numeric: true }))
      .map((b) => {
        const m = b.metadata || {};
        const paid = n(b.bill_amount) - n(b.balance_amount);
        st.amt += n(b.bill_amount); st.paid += paid; st.bal += n(b.balance_amount);
        return [m.challan_no || b.reference_no || '', dmy(b.reference_date), clean(m.truck_number || ''), fmt0(b.bill_amount), fmt(paid), fmt(b.balance_amount), b.is_settled ? 'PAID' : paid > 0 ? 'PART PAID' : 'DUE'];
      });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text('CHALLAN-WISE SUMMARY', M, y - 1.5);
    autoTable(doc, {
      startY: y,
      head: [['Challan', 'Date', 'Truck', 'Bhada', 'Paid', 'Balance', 'Status']],
      body: sBody,
      foot: [['TOTAL', '', '', fmt0(st.amt), fmt0(st.paid), fmt0(st.bal), '']],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: { ...line, fontSize: 7.5, cellPadding: 1.1, lineWidth: 0.15, halign: 'right' },
      headStyles: { ...line, fontStyle: 'bold', halign: 'center', lineWidth: 0.25, fillColor: [235, 235, 235] },
      footStyles: { ...line, fontStyle: 'bold', lineWidth: 0.25, fillColor: [235, 235, 235] },
      columnStyles: { 0: { halign: 'center', fontStyle: 'bold', cellWidth: 20 }, 1: { halign: 'center', cellWidth: 22 }, 2: { halign: 'left', cellWidth: 30 }, 6: { halign: 'center', cellWidth: 22, fontStyle: 'bold' } },
      tableWidth: 'wrap',
      margin: { left: M, right: M, top: 13, bottom: 9 },
      didDrawPage: () => { const p = doc.getCurrentPageInfo().pageNumber; if (p > start) header(p); },
    });
  }

  let fy = doc.lastAutoTable.finalY + 14;
  if (fy > H - 12) { doc.addPage(); header(doc.getNumberOfPages()); fy = 25; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text('Driver signature: ________________', M, fy);
  doc.text('For S. S. TRANSPORT CORPORATION: ________________', W - M, fy, { align: 'right' });
  return doc;
}

// ── amount in words (Indian system) ──
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (x) => (x < 20 ? ONES[x] : `${TENS[Math.floor(x / 10)]}${x % 10 ? ` ${ONES[x % 10]}` : ''}`);
const three = (x) => [Math.floor(x / 100) ? `${ONES[Math.floor(x / 100)]} Hundred` : '', two(x % 100)].filter(Boolean).join(' ');
export function inWords(amount) {
  let v = Math.round(n(amount));
  if (!v) return 'Zero Rupees Only';
  const parts = [];
  const crore = Math.floor(v / 10000000); v %= 10000000;
  const lakh = Math.floor(v / 100000); v %= 100000;
  const thousand = Math.floor(v / 1000); v %= 1000;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (v) parts.push(three(v));
  return `${parts.join(' ')} Rupees Only`;
}

/** One challan's bhada receipt / bill (portrait A4). */
export function buildChallanReceiptPdf({ detail, rows, challan }) {
  const doc = new jsPDF('portrait', 'mm', 'a4');
  const W = 210;
  const M = 12;
  const name = detail?.ledger?.name || '';
  const phone = detail?.ledger?.phone || '';
  const list = rows.filter((r) => r.challan === challan);
  const charges = list.filter((r) => r.cr > 0);
  const payments = list.filter((r) => r.dr > 0);
  const bill = (detail?.bills || []).find((b) => !b.is_void && (b.metadata?.challan_no || b.reference_no) === challan);
  const bhada = charges.reduce((s, r) => s + r.cr, 0) || n(bill?.bill_amount);
  const paid = payments.reduce((s, r) => s + r.dr, 0);
  const due = bill ? n(bill.balance_amount) : Math.max(bhada - paid, 0);
  const sum = (k) => charges.reduce((s, r) => s + r[k], 0);
  const kanta = sum('kanta'); const ss = sum('ss'); const other = sum('other'); const toll = sum('toll'); const tax = sum('tax'); const diesel = sum('diesel');
  const truck = charges.find((r) => r.truck)?.truck || bill?.metadata?.truck_number || '';
  const tripDate = charges[0]?.date || bill?.reference_date || '';
  const notes = charges.map((r) => r.note).filter(Boolean).join('; ');
  const status = due <= 0.005 ? 'PAID' : paid > 0 ? 'PART PAID' : 'DUE';
  const line = { lineColor: [0, 0, 0], textColor: [0, 0, 0], fillColor: [255, 255, 255] };

  // outer border
  doc.setLineWidth(0.5); doc.rect(6, 6, W - 12, 285);

  doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text('S. S. TRANSPORT CORPORATION', W / 2, 18, { align: 'center' });
  doc.setFontSize(12);
  doc.text('TRUCK BHADA RECEIPT', W / 2, 26, { align: 'center' });
  doc.setLineWidth(0.4); doc.line(M, 30, W - M, 30);

  // info: two columns
  const info = (label, value, x, y) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(label, x, y);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.text(clean(value) || '-', x, y + 5);
  };
  info('Driver / Truck owner', name, M, 37);
  info('Phone', phone, M, 49);
  info('Challan No', challan, W / 2 + 5, 37);
  info('Truck No', truck, W / 2 + 5, 49);
  info('Trip date', dmy(tripDate), W - M - 35, 37);
  info('Printed', dmy(new Date().toISOString()), W - M - 35, 49);

  // status stamp
  doc.setLineWidth(0.8);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  const sw = doc.getTextWidth(status) + 10;
  doc.rect(W - M - sw, 59, sw, 10);
  doc.text(status, W - M - sw / 2, 66, { align: 'center' });

  // weights / notes
  autoTable(doc, {
    startY: 73,
    head: [['Trip details', '']],
    body: [
      ['Kanta parchi weight', kanta ? `${kg(kanta)} kg` : '-'],
      ['SS Transport ka weight', ss ? `${kg(ss)} kg` : '-'],
      ['Fark (kanta - SS)', kanta && ss ? `${(kanta - ss).toLocaleString('en-IN')} kg` : '-'],
      ...(other ? [['Other weight', `${kg(other)} kg`]] : []),
      ['Toll', toll ? `Rs. ${fmt0(toll)}` : '-'],
      ['Sales tax', tax ? `Rs. ${fmt0(tax)}` : '-'],
      ['Advance diesel', diesel ? `Rs. ${fmt0(diesel)}` : '-'],
      ...(notes ? [['Notes', clean(notes)]] : []),
    ],
    theme: 'grid',
    styles: { ...line, fontSize: 9.5, cellPadding: 2, lineWidth: 0.2 },
    headStyles: { ...line, fontStyle: 'bold', fillColor: [235, 235, 235], lineWidth: 0.3 },
    columnStyles: { 0: { cellWidth: 70, fontStyle: 'bold' }, 1: { halign: 'right' } },
    margin: { left: M, right: M },
  });

  // amounts
  const payRows = payments.map((r) => [`Paid ${dmy(r.date)} (${r.voucher_no || ''}${r.mode ? `, ${r.mode}` : ''}${r.bank ? ` - ${clean(r.bank)}` : ''})`, `- ${fmt0(r.dr)}`]);
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 6,
    head: [['Amount', 'Rs.']],
    body: [
      [{ content: 'Truck bhada', styles: { fontStyle: 'bold' } }, { content: fmt0(bhada), styles: { fontStyle: 'bold' } }],
      ...payRows,
      ...(payRows.length ? [[{ content: 'Total paid', styles: { fontStyle: 'bold' } }, { content: `- ${fmt0(paid)}`, styles: { fontStyle: 'bold' } }]] : []),
    ],
    foot: [[due > 0.005 ? 'BALANCE TO PAY' : 'BALANCE', fmt0(due)]],
    theme: 'grid',
    styles: { ...line, fontSize: 10, cellPadding: 2.2, lineWidth: 0.2 },
    headStyles: { ...line, fontStyle: 'bold', fillColor: [235, 235, 235], lineWidth: 0.3 },
    footStyles: { ...line, fontStyle: 'bold', fontSize: 12, fillColor: [225, 225, 225], lineWidth: 0.4 },
    columnStyles: { 1: { halign: 'right', cellWidth: 45 } },
    didParseCell: (d) => { if (d.column.index === 1) d.cell.styles.halign = 'right'; },
    margin: { left: M, right: M },
  });

  let y = doc.lastAutoTable.finalY + 7;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
  doc.text(doc.splitTextToSize(`Bhada in words: ${inWords(bhada)}`, W - 2 * M), M, y);
  y += 6;
  if (due > 0.005) { doc.text(doc.splitTextToSize(`Balance in words: ${inWords(due)}`, W - 2 * M), M, y); y += 6; }

  const sy = Math.max(y + 25, 255);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.line(M, sy, M + 60, sy);
  doc.text('Driver signature', M, sy + 5);
  doc.line(W - M - 70, sy, W - M, sy);
  doc.text('For S. S. TRANSPORT CORPORATION', W - M, sy + 5, { align: 'right' });
  doc.setFontSize(7.5);
  doc.text('Toll, sales tax and advance diesel are shown as notes; the bhada amount is the amount payable.', W / 2, 287, { align: 'center' });
  return doc;
}

/** Preview with challan + date filters, Print and Download. */
export default function DriverBhadaPrintModal({ open, onClose, detail, initialChallan = '' }) {
  const rows = useMemo(() => prepareBhadaRows(detail), [detail]);
  const challans = useMemo(() => {
    const set = new Set(rows.map((r) => r.challan).filter(Boolean));
    return [...set].sort((a, b) => String(b).localeCompare(String(a), undefined, { numeric: true }));
  }, [rows]);
  const [challan, setChallan] = useState('');
  const [format, setFormat] = useState('receipt'); // challan: 'receipt' (portrait) | 'table' (landscape)
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => { if (open) { setChallan(initialChallan || ''); setFormat('receipt'); } }, [open, initialChallan]);

  useEffect(() => {
    if (!open || !detail) return undefined;
    let u = null;
    try {
      const doc = challan && format === 'receipt'
        ? buildChallanReceiptPdf({ detail, rows, challan })
        : buildBhadaPdf({ detail, rows, challan, from, to });
      u = URL.createObjectURL(doc.output('blob'));
      setUrl(u); setErr('');
    } catch (e) { setErr(e.message || 'Could not build PDF'); setUrl(null); }
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [open, detail, rows, challan, from, to, format]);

  if (!open) return null;

  const safeName = String(detail?.ledger?.name || 'driver').replace(/[^\w-]+/g, '_');
  const fileName = `Truck_Bhada_${challan && format === 'receipt' ? 'Receipt_' : ''}${safeName}${challan ? `_Challan_${challan}` : ''}${from ? `_${from}` : ''}${to ? `_to_${to}` : ''}.pdf`;
  const print = () => {
    if (!url) return;
    const f = document.createElement('iframe');
    f.style.display = 'none';
    f.src = url;
    document.body.appendChild(f);
    f.onload = () => { f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
  };
  const download = () => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url; a.download = fileName; a.click();
  };

  const input = 'px-3 py-2 border border-gray-300 rounded-lg text-sm text-black focus:ring-2 focus:ring-blue-500';
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white text-black rounded-2xl shadow-2xl w-full max-w-6xl h-[94vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-200">
          <div className="flex items-center gap-2 mr-auto">
            <div className="p-2 bg-blue-100 rounded-lg"><Printer className="h-5 w-5 text-blue-700" /></div>
            <div>
              <h3 className="text-base font-extrabold">Truck Bhada bill — {detail?.ledger?.name}</h3>
              <p className="text-xs">Ek challan chuno = us trip ka bill · All = poora ledger</p>
            </div>
          </div>
          <select value={challan} onChange={(e) => setChallan(e.target.value)} className={`${input} font-bold`}>
            <option value="">All challans (ledger)</option>
            {challans.map((c) => <option key={c} value={c}>Challan {c} (bill)</option>)}
          </select>
          {challan && (
            <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden">
              {[['receipt', 'Receipt'], ['table', 'Table']].map(([k, l]) => (
                <button key={k} onClick={() => setFormat(k)}
                  className={`px-3 py-2 text-sm font-bold ${format === k ? 'bg-blue-600 text-white' : 'bg-white hover:bg-gray-50'}`}>{l}</button>
              ))}
            </div>
          )}
          {!challan && (
            <>
              <label className="text-xs font-semibold">From</label>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
              <label className="text-xs font-semibold">To</label>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
            </>
          )}
          {(challan || from || to) && (
            <button onClick={() => { setChallan(''); setFrom(''); setTo(''); }} className="text-xs font-bold hover:underline">Clear</button>
          )}
          <button onClick={print} disabled={!url} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-bold rounded-lg hover:bg-blue-700 disabled:opacity-40">
            <Printer className="h-4 w-4" /> Print
          </button>
          <button onClick={download} disabled={!url} className="inline-flex items-center gap-1.5 px-4 py-2 bg-gray-900 text-white text-sm font-bold rounded-lg hover:bg-gray-800 disabled:opacity-40">
            <Download className="h-4 w-4" /> Download
          </button>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 bg-gray-100 rounded-b-2xl overflow-hidden flex items-center justify-center">
          {err ? <p className="text-sm text-red-600">{err}</p>
            : url ? <iframe src={url} title="Truck bhada PDF" className="w-full h-full" />
              : <Loader2 className="h-6 w-6 animate-spin text-blue-600" />}
        </div>
      </div>
    </div>
  );
}
