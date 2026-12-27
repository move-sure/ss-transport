'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Loader2, ArrowLeft, Printer, MessageCircle, RefreshCw, Truck, PackageOpen, PackageCheck, Users, AlertCircle, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/app/utils/auth';
import { useBranch } from '@/components/hub-management/accounts/useBranch';
import { challanAccountsApi, hubApi } from '@/components/hub-management/accounts/api';
import HubProgressBar from '@/components/hub-management/accounts/transport-ledgers/HubProgressBar';
import { HUB_STATUS, hubText } from '@/components/hub-management/accounts/transport-ledgers/shared';
import { inr, formatDate } from '@/components/hub-management/accounts/helpers';
import supabase from '@/app/utils/supabase';
import ChallanHisabSection from '@/components/hub-management/accounts/ChallanHisabSection';
import { useChallanEntryFlows } from '@/components/hub-management/accounts/useChallanEntryFlows';

const clean = (t) => String(t ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\n]/g, '');
const money = (v) => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const grab = (text, re) => { const m = String(text || '').match(re); return m ? Number(String(m[1]).replace(/,/g, '')) || 0 : 0; };
const kg = (v) => (Number(v) ? `${(Number(v) || 0).toLocaleString('en-IN')}` : '-');
const amt = (v) => (Number(v) ? money(v) : '-');
const dt = (v, withTime = false) => {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return formatDate(v);
  const s = d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return withTime ? `${s} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : s;
};
/** notes written after "|" by Bhada jodo / Kaam jodo, minus the parts shown in their own columns */
const notesOf = (e, skip = []) => {
  if (e.note) return e.note;
  const parts = String(e.narration || '').split('|').slice(1).map((x) => x.trim()).filter(Boolean);
  return parts.filter((x) => !skip.some((re) => re.test(x))).map((x) => x.replace(/^Note:\s*/i, '')).join('; ');
};
const TRUCK_SKIP = [/^Kanta parchi weight/i, /^SS Transport ka weight/i, /^Other weight/i, /^Toll/i, /^Sales tax/i, /^Advance diesel/i];

function buildChallanPdf(d, info = {}) {
  const s = d.summary || {};
  const f = d.freight || {};
  const doc = new jsPDF('portrait', 'mm', 'a4');
  const W = 210; const H = 297; const M = 10;
  const line = { lineColor: [0, 0, 0], textColor: [0, 0, 0], fillColor: [255, 255, 255] };
  const base = { theme: 'grid', margin: { left: M, right: M, top: 14, bottom: 12 }, styles: { ...line, fontSize: 8, cellPadding: 1.5, lineWidth: 0.2, overflow: 'linebreak', valign: 'middle' }, headStyles: { ...line, fontStyle: 'bold', fillColor: [230, 230, 230], halign: 'center', lineWidth: 0.25 }, footStyles: { ...line, fontStyle: 'bold', fillColor: [230, 230, 230], lineWidth: 0.25 } };
  const next = (gap = 6) => doc.lastAutoTable.finalY + gap;
  const heading = (text, y) => {
    let yy = y;
    if (yy > H - 30) { doc.addPage(); yy = 18; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
    doc.setFillColor(0, 0, 0); doc.rect(M, yy - 4.2, 2, 5.5, 'F');
    doc.text(text, M + 4, yy);
    return yy + 2.5;
  };

  // ── header ──
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
  doc.text('S. S. TRANSPORT CORPORATION', W / 2, 14, { align: 'center' });
  doc.setFontSize(11.5);
  doc.text('CHALLAN HISAB (TRIP ACCOUNT)', W / 2, 20.5, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
  doc.text(`Printed: ${new Date().toLocaleString('en-IN')}`, W - M, 14, { align: 'right' });
  doc.setLineWidth(0.5); doc.line(M, 23.5, W - M, 23.5);

  // ── 1. challan details ──
  const kv = (k, v) => [{ content: k, styles: { fontStyle: 'bold', fillColor: [245, 245, 245] } }, clean(v ?? '-') || '-'];
  autoTable(doc, {
    ...base,
    startY: heading('1. CHALLAN DETAILS', 30),
    body: [
      [...kv('Challan No', s.challan_no), ...kv('Challan date', formatDate(s.date))],
      [...kv('Branch', info.branch || '-'), ...kv('Dispatch', s.is_dispatched === false ? 'Not dispatched' : dt(info.dispatch_date || s.dispatch_date, true))],
      [...kv('Truck No', s.truck_number), ...kv('Hub received', s.is_received_at_hub || info.received_at ? dt(info.received_at, true) || 'Yes' : 'Not received yet')],
      [...kv('Driver', [s.driver_name, s.driver_mobile].filter(Boolean).join(' - ')), ...kv('Received by', info.received_by || '-')],
      [...kv('Owner', s.owner_name), ...kv('Load', `${s.bilties || 0} bilties | ${s.packages || 0} nag | ${kg(s.weight)} kg`)],
      ...(info.remarks ? [[...kv('Remarks', info.remarks).slice(0, 1), { content: clean(info.remarks), colSpan: 3 }]] : []),
    ],
    columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 65 }, 2: { cellWidth: 28 } },
  });

  // ── 2. summary ──
  const fr = Number(f.total ?? s.freight_total) || 0;
  const pct = (v) => (fr ? `${((Number(v) || 0) / fr * 100).toFixed(1)}%` : '-');
  const heads = [['Truck bhada', d.truck], ['Loading labour', d.loading], ['Unloading labour', d.unloading], ['Other labour', d.other_labour]]
    .filter(([l, sec]) => l !== 'Other labour' || sec?.entries?.length);
  autoTable(doc, {
    ...base,
    startY: heading('2. HISAB SUMMARY', next(8)),
    head: [['Head', 'Entries', 'Amount', 'Paid', 'Baaki', '% of freight']],
    body: [
      [{ content: 'FREIGHT (bilties)', styles: { fontStyle: 'bold' } }, String(f.bilties ?? s.bilties ?? ''), { content: money(fr), styles: { fontStyle: 'bold' } },
        `Paid ${money(f.paid)}`, `To-pay ${money(f.topay)}`, Number(f.tbb) ? `TBB ${money(f.tbb)}` : '100%'],
      ...heads.map(([l, sec]) => [`  less: ${l}`, String(sec?.entries?.length || 0), money(sec?.total), money(sec?.paid), money(sec?.baaki), pct(sec?.total)]),
      [{ content: 'KUL KHARCHA', styles: { fontStyle: 'bold' } }, '', { content: money(s.total_expense), styles: { fontStyle: 'bold' } }, money(s.paid), money(s.baaki), pct(s.total_expense)],
    ],
    foot: [['BACHA (freight - kharcha)', '', money(s.margin), '', '', pct(s.margin)]],
    columnStyles: { 0: { cellWidth: 58 }, 1: { halign: 'center', cellWidth: 16 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', cellWidth: 26 } },
    didParseCell: (c) => { if (c.section === 'foot' && c.column.index >= 2) c.cell.styles.halign = 'right'; },
  });

  // ── 2A. unloading status (hub) ──
  const hub = info.hub;
  if (hub?.hub_counts) {
    const hc = hub.hub_counts; const comp = hub.completion || {};
    const clear = comp.is_completed;
    const stateText = clear
      ? `CLEAR - challan completed${comp.completed_at ? ` on ${dt(comp.completed_at, true)}` : ''}${comp.completed_by_name ? ` by ${clean(comp.completed_by_name)}` : ''}`
      : comp.state === 'ready' ? 'READY TO COMPLETE - every bilty marked, not completed yet'
        : `NOT CLEAR - ${hc.pending || 0} bilties not marked yet`;
    let y2 = heading('2A. UNLOADING STATUS (HUB)', next(8));
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    doc.setFillColor(clear ? 225 : 245, clear ? 245 : 235, clear ? 225 : 225);
    doc.rect(M, y2, W - 2 * M, 7, 'F');
    doc.text(stateText, M + 2, y2 + 4.8);
    autoTable(doc, {
      ...base,
      startY: y2 + 8,
      head: [['Crossing done', 'Godown', 'Short', 'Nahi aaya', 'Godown se delivery', 'Pending', 'Total', 'Open items']],
      body: [[hc.crossing_done || 0, hc.in_godown || 0, hc.short || 0, hc.not_received || 0, hc.delivered_from_godown || 0, hc.pending || 0, hc.total || 0, hc.open_items || 0]],
      styles: { ...base.styles, halign: 'center', fontStyle: 'bold', fontSize: 9 },
    });
    const open = (hub.bilties || []).filter((b) => !['crossing_done', 'delivered_from_godown'].includes(b.hub?.status || 'pending'));
    if (open.length) {
      autoTable(doc, {
        ...base,
        startY: next(3),
        head: [['GR', 'Consignee', 'Pkg', 'Status', 'Remark']],
        body: open.map((b) => {
          const st = b.hub?.status || 'pending';
          return [b.gr_no, clean(b.consignee || '-'), st === 'short' ? `${b.hub?.received_packages ?? '?'}/${b.packages}` : String(b.packages ?? ''),
            clean(st === 'pending' ? 'PENDING (not marked)' : hubText(b.hub)), clean(b.hub?.remark || '')];
        }),
        columnStyles: { 0: { cellWidth: 22, fontStyle: 'bold' }, 1: { cellWidth: 55 }, 2: { cellWidth: 14, halign: 'center' }, 3: { cellWidth: 40 } },
      });
    } else {
      doc.setFont('helvetica', 'italic'); doc.setFontSize(8);
      doc.text('No open items - every bilty crossed / delivered.', M, next(4));
    }
  }

  // ── 3. truck hisab ──
  const truckEntries = d.truck?.entries || [];
  const truckBody = [];
  let tt = { kanta: 0, ss: 0, bhada: 0, toll: 0, tax: 0, diesel: 0, amount: 0, baaki: 0 };
  truckEntries.forEach((e) => {
    const n = e.narration || ''; const bd = e.breakdown || {};
    const kanta = bd.kanta_parchi_weight || grab(n, /Kanta parchi weight\s*=\s*([\d,.]+)/i);
    const ss = bd.ss_transport_weight || grab(n, /SS Transport ka weight\s*=\s*([\d,.]+)/i);
    const other = bd.other_weight || grab(n, /Other weight\s*=\s*([\d,.]+)/i);
    const toll = bd.toll || grab(n, /Toll\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i);
    const tax = bd.sales_tax || grab(n, /Sales tax\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i);
    const diesel = bd.advance_diesel || grab(n, /Advance diesel\s*=\s*(?:Rs\.?|₹)?\s*([\d,.]+)/i);
    const bhada = bd.bhada || e.amount;
    tt = { kanta: tt.kanta + kanta, ss: tt.ss + ss, bhada: tt.bhada + Number(bhada), toll: tt.toll + toll, tax: tt.tax + tax, diesel: tt.diesel + diesel, amount: tt.amount + Number(e.amount), baaki: tt.baaki + Number(e.baaki) };
    truckBody.push([clean(e.ledger_name), `${e.voucher_no || ''}\n${formatDate(e.voucher_date)}`, kg(kanta), kg(ss), kanta && ss ? kg(kanta - ss) : '-', kg(other), amt(bhada), amt(toll), amt(tax), amt(diesel), money(e.amount), money(e.baaki)]);
    const note = notesOf(e, TRUCK_SKIP);
    if (note) truckBody.push([{ content: `Notes: ${clean(note)}`, colSpan: 12, styles: { fontStyle: 'italic', fontSize: 7.5 } }]);
  });
  autoTable(doc, {
    ...base,
    startY: heading(`3. TRUCK HISAB  (Total ${money(d.truck?.total)} | Paid ${money(d.truck?.paid)} | Baaki ${money(d.truck?.baaki)})`, next(8)),
    head: [['Driver / Owner', 'Voucher', 'Kanta Wt', 'SS Wt', 'Fark', 'Other Wt', 'Bhada', 'Toll', 'Sales Tax', 'Adv Diesel', 'Amount', 'Baaki']],
    body: truckBody.length ? truckBody : [[{ content: 'Abhi entry nahi (no truck entry yet)', colSpan: 12, styles: { halign: 'center', fontStyle: 'italic' } }]],
    foot: truckBody.length ? [['TOTAL', '', kg(tt.kanta), kg(tt.ss), tt.kanta && tt.ss ? kg(tt.kanta - tt.ss) : '-', '', money(tt.bhada), amt(tt.toll), amt(tt.tax), amt(tt.diesel), money(tt.amount), money(tt.baaki)]] : undefined,
    columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 17, halign: 'center' }, ...Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => [i, { halign: 'right' }])) },
    didParseCell: (c) => { if (c.section === 'foot' && c.column.index >= 2) c.cell.styles.halign = 'right'; },
  });
  doc.setFont('helvetica', 'italic'); doc.setFontSize(7);
  doc.text('Weights in kg. Toll / sales tax / advance diesel are noted with the entry; Amount is the bhada payable.', M, next(3.5));

  // ── 4/5/6. labour tables ──
  const LAB = [['unloading', 'Unloading'], ['crossing', 'Crossing'], ['dala_munshiyana', 'Dala Munsh.'], ['labour_wage', 'Wage'], ['other_charge', 'Other']];
  const labourTable = (no, title, sec, isLoading = false) => {
    // the first charge is stored as `unloading`; on a loading ledger it is the loading charge
    const LAB_COLS = LAB.map(([k, l]) => [k, isLoading && k === 'unloading' ? 'Loading' : l]);
    const entries = sec?.entries || [];
    const body = [];
    const tot = { weight: 0, amount: 0, paid: 0, baaki: 0, ...Object.fromEntries(LAB.map(([k]) => [k, 0])) };
    entries.forEach((e) => {
      const bd = e.breakdown || {};
      tot.weight += Number(bd.weight) || 0; tot.amount += Number(e.amount) || 0; tot.paid += Number(e.paid) || 0; tot.baaki += Number(e.baaki) || 0;
      LAB.forEach(([k]) => { tot[k] += Number(bd[k]) || 0; });
      body.push([clean(e.ledger_name), `${e.voucher_no || ''}\n${formatDate(e.voucher_date)}`, kg(bd.weight), ...LAB.map(([k]) => amt(bd[k])), money(e.amount), money(e.paid), money(e.baaki)]);
      const note = notesOf(e);
      if (note) body.push([{ content: `Notes: ${clean(note)}`, colSpan: 11, styles: { fontStyle: 'italic', fontSize: 7.5 } }]);
      if (!e.breakdown) body.push([{ content: 'Old entry - cost breakdown not saved', colSpan: 11, styles: { fontStyle: 'italic', fontSize: 7 } }]);
    });
    autoTable(doc, {
      ...base,
      startY: heading(`${no}. ${title}  (Total ${money(sec?.total)} | Paid ${money(sec?.paid)} | Baaki ${money(sec?.baaki)})`, next(9)),
      head: [['Labour ledger', 'Voucher', 'Weight', ...LAB_COLS.map(([, l]) => l), 'Total', 'Paid', 'Baaki']],
      body: body.length ? body : [[{ content: 'Abhi entry nahi (no entry yet)', colSpan: 11, styles: { halign: 'center', fontStyle: 'italic' } }]],
      foot: entries.length ? [['TOTAL', '', kg(tot.weight), ...LAB.map(([k]) => amt(tot[k])), money(tot.amount), money(tot.paid), money(tot.baaki)]] : undefined,
      columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 18, halign: 'center' }, ...Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => [i, { halign: 'right' }])) },
      didParseCell: (c) => { if (c.section === 'foot' && c.column.index >= 2) c.cell.styles.halign = 'right'; },
    });
  };
  labourTable(4, 'LOADING LABOUR', d.loading, true);
  labourTable(5, 'UNLOADING LABOUR', d.unloading);
  if (d.other_labour?.entries?.length) labourTable(6, 'OTHER LABOUR', d.other_labour);

  // ── signatures + page numbers ──
  let y = next(22);
  if (y > H - 20) { doc.addPage(); y = 30; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.line(M, y, M + 50, y); doc.text('Prepared by', M, y + 4.5);
  doc.line(W / 2 - 25, y, W / 2 + 25, y); doc.text('Checked by', W / 2, y + 4.5, { align: 'center' });
  doc.line(W - M - 62, y, W - M, y); doc.text('For S. S. TRANSPORT CORPORATION', W - M, y + 4.5, { align: 'right' });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.text(`Challan ${clean(s.challan_no)} - Challan Hisab`, M, H - 5);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 5, { align: 'right' });
  }
  return doc;
}

export default function ChallanHisabPage() {
  const { challan_no: raw } = useParams();
  const challanNo = decodeURIComponent(raw || '');
  const router = useRouter();
  const { user } = useAuth();
  const { branchId, isAllBranches } = useBranch();
  const effectiveBranchId = isAllBranches ? user?.branch_id : branchId;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [hub, setHub] = useState(null);

  // Extra challan details for the print (dispatch / hub received / remarks / branch)
  const loadChallanInfo = async (summary) => {
    try {
      let q = supabase.from('challan_details').select('dispatch_date, received_at_hub_timing, received_by_user, remarks, branch_id');
      q = summary?.challan_id ? q.eq('id', summary.challan_id) : q.eq('challan_no', summary?.challan_no);
      const { data: row } = await q.maybeSingle();
      if (!row) return {};
      const [br, us] = await Promise.all([
        row.branch_id ? supabase.from('branches').select('branch_name, branch_code').eq('id', row.branch_id).maybeSingle() : Promise.resolve({ data: null }),
        row.received_by_user ? supabase.from('users').select('name, username').eq('id', row.received_by_user).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      return {
        dispatch_date: row.dispatch_date,
        received_at: row.received_at_hub_timing,
        received_by: us.data?.name || us.data?.username || '',
        remarks: row.remarks || '',
        branch: br.data ? [br.data.branch_name, br.data.branch_code].filter(Boolean).join(' - ') : '',
      };
    } catch (_) {
      return {};
    }
  };

  const load = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setLoading(true);
      setError(null);
      const res = await challanAccountsApi.get(challanNo);
      setData(res.data);
      // unloading status of the same challan (hub screens) — optional
      hubApi.challan(res.data?.summary?.challan_no || challanNo).then((h) => setHub(h.data || null)).catch(() => setHub(null));
    } catch (err) {
      setError(err.message || 'Load nahi hua');
    } finally {
      setLoading(false);
    }
  }, [challanNo]);

  useEffect(() => { if (challanNo) load(); }, [challanNo, load]);

  const flows = useChallanEntryFlows({ user, branchId: effectiveBranchId, onDone: () => load(true) });

  if (loading) return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-indigo-600 animate-spin" /></div>;
  if (error || !data) {
    return (
      <div className="p-6 text-black">
        <button onClick={() => router.push('/hub-management/accounts/challans')} className="inline-flex items-center gap-1 text-sm font-bold mb-4"><ArrowLeft className="w-4 h-4" /> Challan Hisab</button>
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-800 font-semibold rounded-xl px-4 py-3"><AlertCircle className="w-5 h-5" /> {error || 'Not found'}</div>
      </div>
    );
  }

  const s = data.summary || {};
  const f = data.freight || {};
  const hints = [s.truck_number, s.driver_name, s.owner_name].filter(Boolean);

  const print = async () => {
    setPrinting(true);
    const info = await loadChallanInfo(s);
    setPrinting(false);
    const url = URL.createObjectURL(buildChallanPdf(data, { ...info, hub }).output('blob'));
    const fr = document.createElement('iframe');
    fr.style.display = 'none'; fr.src = url;
    document.body.appendChild(fr);
    fr.onload = () => { fr.contentWindow.print(); setTimeout(() => { fr.remove(); URL.revokeObjectURL(url); }, 60000); };
  };
  const whatsapp = () => {
    const text = `Challan ${s.challan_no} (${formatDate(s.date)})${s.truck_number ? ` · ${s.truck_number}` : ''}\nFreight ₹${inr(s.freight_total)}\nTruck ₹${inr(s.truck_bhada)}\nLoading ₹${inr(s.loading_labour)}\nUnloading ₹${inr(s.unloading_labour)}${Number(s.other_labour) ? `\nOther labour ₹${inr(s.other_labour)}` : ''}\nKharcha ₹${inr(s.total_expense)}\n*Bacha ₹${inr(s.margin)}*`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <div className="w-full px-4 sm:px-6 py-5 text-black space-y-4">
      <button onClick={() => router.push('/hub-management/accounts/challans')} className="inline-flex items-center gap-1 text-sm font-bold"><ArrowLeft className="w-4 h-4" /> Challan Hisab</button>

      {/* header */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-extrabold">Challan {s.challan_no}</h1>
          <p className="text-base font-semibold mt-1">
            {formatDate(s.date)}{s.truck_number ? ` · ${s.truck_number}` : ''}{s.driver_name ? ` · ${s.driver_name}` : ''}{s.owner_name ? ` (owner: ${s.owner_name})` : ''}
          </p>
          <p className="text-sm text-gray-700">
            {s.bilties} bilties · {s.packages} nag · {inr(s.weight)} kg
            {s.is_dispatched === false ? ' · not dispatched' : ''}{s.is_received_at_hub ? ' · hub received' : ''}
          </p>
          {s.missing?.length > 0 && (
            <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-sm font-bold">
              <AlertTriangle className="w-4 h-4" /> Entry baaki: {s.missing.map((m) => ({ truck: 'Truck', loading: 'Loading', unloading: 'Unloading' }[m] || m)).join(', ')}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={() => load(true)} className="p-3 rounded-xl border border-gray-300 hover:bg-gray-50" title="Refresh"><RefreshCw className="w-5 h-5" /></button>
          <button onClick={print} disabled={printing} className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-gray-900 text-white font-bold disabled:opacity-60">{printing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Printer className="w-5 h-5" />} Print</button>
          <button onClick={whatsapp} className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-green-600 text-green-700 font-bold hover:bg-green-50"><MessageCircle className="w-5 h-5" /> WhatsApp</button>
        </div>
      </div>

      {/* freight / kharcha / bacha */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-800">Freight</p>
          <p className="text-3xl font-extrabold">₹{inr(f.total ?? s.freight_total)}</p>
          <p className="text-sm mt-1">To-pay <b>₹{inr(f.topay)}</b> · Paid <b>₹{inr(f.paid)}</b>{Number(f.tbb) ? <> · TBB <b>₹{inr(f.tbb)}</b></> : null}</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-xs font-extrabold uppercase tracking-wider text-rose-800">Kharcha</p>
          <p className="text-3xl font-extrabold">₹{inr(s.total_expense)}</p>
          <p className="text-sm mt-1">Paid <b>₹{inr(s.paid)}</b> · Baaki <b className="text-rose-700">₹{inr(s.baaki)}</b></p>
          <p className="text-xs mt-1">Truck {inr(s.truck_bhada)} · Loading {inr(s.loading_labour)} · Unloading {inr(s.unloading_labour)}{Number(s.other_labour) ? ` · Other ${inr(s.other_labour)}` : ''}</p>
        </div>
        <div className={`rounded-2xl border p-5 ${Number(s.margin) >= 0 ? 'border-emerald-300 bg-emerald-50' : 'border-rose-300 bg-rose-50'}`}>
          <p className="text-xs font-extrabold uppercase tracking-wider">Bacha (margin)</p>
          <p className={`text-3xl font-extrabold ${Number(s.margin) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>₹{inr(s.margin)}</p>
          <p className="text-sm mt-1">freight − kharcha</p>
        </div>
      </div>

      {hub?.hub_counts && (() => {
        const hc = hub.hub_counts; const comp = hub.completion || {};
        const open = (hub.bilties || []).filter((b) => !['crossing_done', 'delivered_from_godown'].includes(b.hub?.status || 'pending'));
        const clear = comp.is_completed;
        return (
          <div className={`rounded-2xl border-2 p-5 ${clear ? 'border-emerald-400 bg-emerald-50' : comp.state === 'ready' ? 'border-amber-300 bg-amber-50' : 'border-rose-300 bg-rose-50'}`}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider">Unloading sheet (hub)</p>
                <p className={`text-2xl font-extrabold ${clear ? 'text-emerald-700' : comp.state === 'ready' ? 'text-amber-800' : 'text-rose-700'}`}>
                  {clear ? '✓ Clear — challan complete' : comp.state === 'ready' ? 'Sab mark, complete baaki' : `Clear nahi — ${hc.pending || 0} pending`}
                </p>
                <p className="text-sm mt-0.5">
                  {hc.crossing_done || 0} crossing · {hc.in_godown || 0} godown · {hc.short || 0} short · {hc.not_received || 0} nahi aaya · {hc.delivered_from_godown || 0} delivered · {hc.pending || 0} pending
                  {clear && comp.completed_at ? ` · completed ${new Date(comp.completed_at).toLocaleString('en-IN')}` : ''}
                </p>
              </div>
              <Link href={`/hub-management/accounts/transport-challans/${encodeURIComponent(s.challan_no)}`} className="px-4 py-2 rounded-xl bg-white border border-gray-300 font-bold text-sm hover:bg-gray-50">Hub challan kholo ▸</Link>
            </div>
            <div className="mt-3"><HubProgressBar counts={hc} height="h-3" /></div>
            {open.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {open.slice(0, 40).map((b) => {
                  const st = b.hub?.status || 'pending';
                  return (
                    <span key={b.gr_no} className={`px-2 py-1 rounded-lg border text-xs font-bold ${HUB_STATUS[st]?.soft || ''}`} title={b.hub?.remark || ''}>
                      {b.gr_no} · {st === 'pending' ? 'Pending' : hubText(b.hub)}
                    </span>
                  );
                })}
                {open.length > 40 && <span className="text-xs font-bold">+{open.length - 40} aur</span>}
              </div>
            )}
          </div>
        );
      })()}

      <ChallanHisabSection section={data.truck} kind="driver" accent="blue" icon={Truck}
        addLabel="Bhada jodo" onAdd={() => flows.startBhada(s.challan_no, hints)}
        onEdit={(e) => flows.editTruck(e, s)} onPay={(e) => flows.pay(e, 'driver')} />
      <ChallanHisabSection section={data.loading} kind="labour" accent="cyan" icon={PackageCheck} isLoading
        addLabel="Kaam jodo" onAdd={() => flows.startLabour(s.challan_no, 'load')}
        onEdit={(e) => flows.editLabour(e)} onPay={(e) => flows.pay(e, 'labour')} />
      <ChallanHisabSection section={data.unloading} kind="labour" accent="violet" icon={PackageOpen}
        addLabel="Kaam jodo" onAdd={() => flows.startLabour(s.challan_no, 'unload')}
        onEdit={(e) => flows.editLabour(e)} onPay={(e) => flows.pay(e, 'labour')} />
      <ChallanHisabSection section={data.other_labour} kind="labour" accent="gray" icon={Users} hideWhenEmpty
        addLabel="Kaam jodo" onAdd={() => flows.startLabour(s.challan_no, null)}
        onEdit={(e) => flows.editLabour(e)} onPay={(e) => flows.pay(e, 'labour')} />

      <p className="text-xs text-gray-700">
        Loading / Unloading labour ledger ke <b>naam</b> se tay hota hai (&quot;Loading&quot; ya &quot;Unloading&quot; naam mein hona chahiye). Naam ✎ Edit details se badal sakte ho.
      </p>

      {flows.modals}
    </div>
  );
}
