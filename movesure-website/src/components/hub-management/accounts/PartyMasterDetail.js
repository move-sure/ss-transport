'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  Loader2, AlertCircle, Plus, Search, ArrowLeft, Phone, Pencil, RefreshCw,
  MessageCircle, BookOpen, FileText, Inbox, CheckSquare,
} from 'lucide-react';
import { inr, formatDate, todayLocalDate, balanceText, TONE_TEXT, TONE_BG } from './helpers';
import { customAlert } from '@/components/common/alert-system';
import BillsTable from './BillsTable';
import AddPartyModal from './AddPartyModal';
import EditVoucherModal from './EditVoucherModal';
import BulkSelectBar from './BulkSelectBar';
import { useBulkDelete } from './useBulkDelete';
import LedgerEditModal from './LedgerEditModal';
import { AttachChip } from './VoucherAttachments';

/**
 * Simple "khata" screen shared by Transport, Truck Bhada and Labour.
 * Left: big searchable list with Lena hai / Dena hai. Right: the party's
 * khata (passbook) + action buttons passed in as children({ detail, refreshDetail }).
 *
 * entryLabels: how to name a bill entry on each side, e.g.
 *   { dr: 'Bill (lena)', cr: 'Bhada' }
 */
export default function PartyMasterDetail({
  icon: Icon, title, subtitle, partyLabel, addFields,
  listFn, createFn, detailFn,
  branchId, userId,
  entryLabels = { dr: 'Bill (lena)', cr: 'Bill (dena)' },
  emptyAction,
  onPrintBill, // optional (bill, detail) => void — adds a Print button on each bill
  onEditEntry, // optional (row, detail) => true if the screen opens its own edit form
  canAdvanced = false, // accountant / owner: opening balance + deactivate in Edit details
  children,
}) {
  const [list, setList] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [search, setSearch] = useState('');
  const [sideFilter, setSideFilter] = useState('all'); // all | lena | dena | nil

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const [tab, setTab] = useState('khata');
  const [range, setRange] = useState('all'); // all | today | month | custom
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [editVoucherId, setEditVoucherId] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const [showEditDetails, setShowEditDetails] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const longPress = useRef(null);

  const loadList = useCallback(async () => {
    if (!branchId) return;
    try {
      setListLoading(true);
      setListError(null);
      const res = await listFn(branchId);
      setList(res.data || []);
    } catch (err) {
      setListError(err.message || `Failed to load ${partyLabel.toLowerCase()}s`);
    } finally {
      setListLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  useEffect(() => { loadList(); }, [loadList]);

  // deep link: ?ledger=<id> opens that party (used by Challan Hisab)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('ledger');
    if (id) setSelectedId(id);
  }, []);

  // "Challan 0441" in a narration → link to Challan Hisab
  const withChallanLink = (text) => {
    const t = String(text || '-');
    const m = t.match(/Challan\s+([A-Za-z0-9-]+)/i);
    if (!m) return t;
    const i = m.index;
    return (
      <>
        {t.slice(0, i)}
        <Link href={`/hub-management/accounts/challans/${encodeURIComponent(m[1])}`} onClick={(e) => e.stopPropagation()}
          className="font-bold text-indigo-700 hover:underline">{m[0]}</Link>
        {t.slice(i + m[0].length)}
      </>
    );
  };

  const loadDetail = useCallback(async (id, quiet = false) => {
    if (!id) return;
    try {
      if (!quiet) setDetailLoading(true);
      setDetailError(null);
      const res = await detailFn(id);
      setDetail(res.data);
    } catch (err) {
      setDetailError(err.message || 'Failed to load');
    } finally {
      setDetailLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (selectedId) { setTab('khata'); setSelectMode(false); loadDetail(selectedId); } }, [selectedId, loadDetail]);

  const refreshDetail = () => { loadDetail(selectedId, true); loadList(); };

  const bulk = useBulkDelete({
    userId,
    onDone: (res) => {
      customAlert(res.message || 'Done', res.failed ? 'warning' : 'success');
      loadDetail(selectedId, true);
      loadList();
      if (!res.failed) setSelectMode(false);
    },
  });
  const exitSelect = () => { setSelectMode(false); bulk.clear(); };

  // ── list: totals + filters ──
  const totals = useMemo(() => {
    let lena = 0, dena = 0, lenaN = 0, denaN = 0;
    list.forEach((p) => {
      const b = Number(p.balance) || 0;
      if (!b) return;
      if (p.balance_type === 'dr') { lena += b; lenaN++; } else { dena += b; denaN++; }
    });
    return { lena, dena, lenaN, denaN };
  }, [list]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list
      .filter((p) => !q || p.name.toLowerCase().includes(q) || String(p.phone || '').includes(q) || String(p.description || '').toLowerCase().includes(q))
      .filter((p) => {
        const b = Number(p.balance) || 0;
        if (sideFilter === 'lena') return b > 0 && p.balance_type === 'dr';
        if (sideFilter === 'dena') return b > 0 && p.balance_type === 'cr';
        if (sideFilter === 'nil') return !b;
        return true;
      })
      .sort((a, b) => (Number(b.balance) || 0) - (Number(a.balance) || 0));
  }, [list, search, sideFilter]);

  // ── khata rows (newest first, date filtered) ──
  const khata = useMemo(() => {
    const rows = [...(detail?.statement || [])];
    const today = todayLocalDate();
    const monthStart = today.slice(0, 8) + '01';
    const lo = range === 'today' ? today : range === 'month' ? monthStart : range === 'custom' ? from : '';
    const hi = range === 'today' ? today : range === 'custom' ? to : '';
    return rows
      .filter((s) => (!lo || s.voucher_date >= lo) && (!hi || s.voucher_date <= hi))
      .reverse();
  }, [detail, range, from, to]);

  const selectable = khata.filter((s) => s.voucher_id);
  const selectedRows = selectable.filter((s) => bulk.selected.has(s.voucher_id));
  const allSelected = selectable.length > 0 && selectedRows.length === selectable.length;
  const toggleAll = () => bulk.setSelected(allSelected ? new Set() : new Set(selectable.map((s) => s.voucher_id)));
  // Long-press a row (phone) → select mode with that row ticked
  const pressStart = (id) => {
    if (!id || selectMode) return;
    longPress.current = setTimeout(() => { setSelectMode(true); bulk.setSelected(new Set([id])); }, 550);
  };
  const pressEnd = () => clearTimeout(longPress.current);

  const entryKind = (s) => {
    if (s.voucher_type === 'receipt') return { label: 'Paisa Aaya', cls: 'bg-emerald-100 text-emerald-800' };
    if (s.voucher_type === 'payment') return { label: 'Paisa Diya', cls: 'bg-rose-100 text-rose-800' };
    if (s.bill_allocation_type === 'new_ref' || s.voucher_type === 'sales' || s.voucher_type === 'purchase') {
      return s.entry_type === 'dr'
        ? { label: entryLabels.dr, cls: 'bg-blue-100 text-blue-800' }
        : { label: entryLabels.cr, cls: 'bg-amber-100 text-amber-800' };
    }
    return s.entry_type === 'dr'
      ? { label: 'Lena +', cls: 'bg-gray-100 text-gray-800' }
      : { label: 'Dena +', cls: 'bg-gray-100 text-gray-800' };
  };

  const shareWhatsApp = () => {
    if (!detail) return;
    const b = balanceText(detail.balance?.balance_type, detail.balance?.balance);
    const last = (detail.statement || []).slice(-5).reverse()
      .map((s) => `${formatDate(s.voucher_date)}  ${entryKind(s).label}  ₹${inr(s.amount)}`).join('\n');
    const text = `Namaste ${detail.ledger?.name},\nSS Transport hisab (${formatDate(todayLocalDate())}):\n*${b.text}*\n\nLast entries:\n${last || '-'}`;
    const phone = String(detail.ledger?.phone || '').replace(/\D/g, '').slice(-10);
    const url = `https://wa.me/${phone.length === 10 ? `91${phone}` : ''}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener');
  };

  const bal = detail ? balanceText(detail.balance?.balance_type, detail.balance?.balance) : null;
  const openBillCount = (detail?.bills || []).filter((b) => !b.is_settled && !b.is_void).length;

  return (
    <div className="h-full flex flex-col bg-gray-50 text-black">
      {/* ── Top: title + totals ── */}
      <div className="flex-shrink-0 bg-white border-b border-gray-200 px-4 sm:px-6 py-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center"><Icon className="w-6 h-6" /></div>
            <div>
              <h1 className="text-2xl font-extrabold leading-tight">{title}</h1>
              {subtitle && <p className="text-sm text-gray-700">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-stretch gap-3 flex-wrap">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 min-w-[150px]">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Kul lena hai</p>
              <p className="text-2xl font-extrabold text-emerald-700">₹{inr(totals.lena)}</p>
              <p className="text-xs text-gray-700">{totals.lenaN} {partyLabel.toLowerCase()} · they owe us</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 min-w-[150px]">
              <p className="text-xs font-bold uppercase tracking-wide text-rose-800">Kul dena hai</p>
              <p className="text-2xl font-extrabold text-rose-700">₹{inr(totals.dena)}</p>
              <p className="text-xs text-gray-700">{totals.denaN} {partyLabel.toLowerCase()} · we owe them</p>
            </div>
            <button onClick={() => setShowAdd(true)}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 font-bold flex items-center gap-2 shadow-sm">
              <Plus className="w-5 h-5" /> Naya {partyLabel}
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* ── Left: list ── */}
        <div className={`${selectedId ? 'hidden lg:flex' : 'flex'} w-full lg:w-[400px] flex-shrink-0 flex-col bg-white border-r border-gray-200`}>
          <div className="p-3 border-b border-gray-200 space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-700" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`${partyLabel} ka naam ya phone…`}
                className="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-xl text-base text-black focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div className="flex gap-1.5">
              {[
                { id: 'all', label: `Sab (${list.length})`, cls: 'bg-gray-900 text-white' },
                { id: 'lena', label: 'Lena hai', cls: 'bg-emerald-600 text-white' },
                { id: 'dena', label: 'Dena hai', cls: 'bg-rose-600 text-white' },
                { id: 'nil', label: 'Barabar', cls: 'bg-gray-600 text-white' },
              ].map((c) => (
                <button key={c.id} onClick={() => setSideFilter(c.id)}
                  className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-bold border ${sideFilter === c.id ? `${c.cls} border-transparent` : 'bg-white border-gray-300 text-black hover:bg-gray-50'}`}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {listLoading && <div className="p-8 text-center"><Loader2 className="w-6 h-6 mx-auto text-emerald-600 animate-spin" /></div>}
            {listError && <div className="p-4 text-sm font-semibold text-red-700">{listError}</div>}
            {!listLoading && !listError && filteredList.length === 0 && (
              <div className="p-8 text-center">
                <Inbox className="w-10 h-10 mx-auto text-gray-400 mb-2" />
                <p className="font-semibold">Koi {partyLabel.toLowerCase()} nahi mila</p>
                <button onClick={() => setShowAdd(true)} className="mt-3 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold">+ Naya {partyLabel}</button>
              </div>
            )}
            {filteredList.map((p) => {
              const b = balanceText(p.balance_type, p.balance);
              const active = selectedId === p.id;
              return (
                <button key={p.id} onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left px-4 py-3.5 border-b border-gray-100 flex items-center gap-3 border-l-4 ${
                    b.tone === 'green' ? 'border-l-emerald-500' : b.tone === 'red' ? 'border-l-rose-500' : 'border-l-gray-300'
                  } ${active ? 'bg-emerald-50' : 'hover:bg-gray-50'}`}>
                  <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-base font-extrabold flex-shrink-0">
                    {p.name?.[0]?.toUpperCase() || '?'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold truncate">{p.name}</p>
                    {p.phone && <p className="text-xs text-gray-700">{p.phone}</p>}
                    {p.description && <p className="text-xs text-gray-600 truncate">{String(p.description).slice(0, 60)}</p>}
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`text-base font-extrabold ${TONE_TEXT[b.tone]}`}>{Number(p.balance) ? `₹${inr(p.balance)}` : '—'}</p>
                    <p className={`text-[11px] font-bold uppercase ${TONE_TEXT[b.tone]}`}>{b.short ? `${b.short} hai` : 'Barabar'}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Right: khata ── */}
        <div className={`${selectedId ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 flex-col overflow-y-auto`}>
          {!selectedId ? (
            <div className="m-auto text-center p-10">
              <BookOpen className="w-14 h-14 mx-auto text-gray-300 mb-3" />
              <p className="text-lg font-bold">Left se {partyLabel.toLowerCase()} chuno</p>
              <p className="text-sm text-gray-700">select a {partyLabel.toLowerCase()} to see the khata</p>
              {emptyAction}
            </div>
          ) : detailLoading ? (
            <div className="m-auto"><Loader2 className="w-8 h-8 text-emerald-600 animate-spin" /></div>
          ) : detailError ? (
            <div className="m-6 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 font-semibold rounded-xl px-4 py-3">
              <AlertCircle className="w-5 h-5 flex-shrink-0" /> {detailError}
            </div>
          ) : detail ? (
            <div className="p-4 sm:p-6 space-y-4">
              {/* header card */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 sm:p-5">
                <button onClick={() => setSelectedId(null)} className="lg:hidden mb-3 inline-flex items-center gap-1 text-sm font-bold">
                  <ArrowLeft className="w-4 h-4" /> Wapas list
                </button>
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-2xl font-extrabold break-words">{detail.ledger?.name}</h2>
                      <button onClick={() => setShowEditDetails(true)} title="Edit details"
                        className="p-1.5 rounded-lg border border-gray-300 hover:bg-blue-50 hover:border-blue-300 text-blue-800">
                        <Pencil className="w-4 h-4" />
                      </button>
                    </div>
                    {detail.ledger?.description ? (
                      <p className={`text-sm text-gray-700 mt-0.5 whitespace-pre-line ${noteOpen ? '' : 'line-clamp-2'}`}>
                        {detail.ledger.description}
                        {!noteOpen && String(detail.ledger.description).length > 120 && (
                          <button onClick={() => setNoteOpen(true)} className="ml-1 text-xs font-bold text-blue-800">…more</button>
                        )}
                      </p>
                    ) : (
                      <button onClick={() => setShowEditDetails(true)} className="text-xs font-semibold text-gray-500 hover:text-blue-800 mt-0.5">+ Note likho</button>
                    )}
                    <div className="flex items-center gap-3 flex-wrap text-sm mt-1">
                      {detail.ledger?.phone && (
                        <a href={`tel:${detail.ledger.phone}`} className="inline-flex items-center gap-1 font-semibold text-blue-700"><Phone className="w-4 h-4" /> {detail.ledger.phone}</a>
                      )}
                      {detail.ledger?.gstin && <span className="font-mono text-xs bg-gray-100 rounded px-2 py-0.5">GST {detail.ledger.gstin}</span>}
                    </div>
                  </div>
                  <div className={`rounded-2xl border px-5 py-3 ${TONE_BG[bal.tone]}`}>
                    <p className={`text-3xl font-extrabold ${TONE_TEXT[bal.tone]}`}>{bal.text}</p>
                    <p className="text-sm text-gray-700">{bal.sub}</p>
                  </div>
                </div>

                <div className="flex gap-2 flex-wrap mt-4">
                  {children({ detail, refreshDetail })}
                  <button onClick={shareWhatsApp}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-base font-bold bg-white border-2 border-green-600 text-green-700 hover:bg-green-50">
                    <MessageCircle className="w-5 h-5" /> WhatsApp
                  </button>
                  <button onClick={refreshDetail} title="Refresh"
                    className="inline-flex items-center gap-2 px-3 py-3 rounded-xl bg-white border border-gray-300 hover:bg-gray-50">
                    <RefreshCw className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* tabs */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex rounded-xl border border-gray-300 bg-white p-1">
                  {[
                    { id: 'khata', label: 'Khata', icon: BookOpen },
                    { id: 'bills', label: `Bills${openBillCount ? ` (${openBillCount} baaki)` : ''}`, icon: FileText },
                  ].map((t) => (
                    <button key={t.id} onClick={() => setTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold ${tab === t.id ? 'bg-gray-900 text-white' : 'hover:bg-gray-100'}`}>
                      <t.icon className="w-4 h-4" /> {t.label}
                    </button>
                  ))}
                </div>
                {tab === 'khata' && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold border ${selectMode ? 'bg-rose-600 text-white border-rose-600' : 'bg-white border-gray-300 hover:bg-gray-50'}`}>
                      <CheckSquare className="w-4 h-4" /> {selectMode ? 'Select band karo' : 'Select'}
                    </button>
                    <span className="w-px h-6 bg-gray-300 mx-1" />
                    {[{ id: 'all', label: 'Sab' }, { id: 'today', label: 'Aaj' }, { id: 'month', label: 'Is mahine' }, { id: 'custom', label: 'Dates' }].map((r) => (
                      <button key={r.id} onClick={() => setRange(r.id)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${range === r.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-gray-300 hover:bg-gray-50'}`}>
                        {r.label}
                      </button>
                    ))}
                    {range === 'custom' && (
                      <>
                        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-black" />
                        <span className="text-sm">to</span>
                        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm text-black" />
                      </>
                    )}
                  </div>
                )}
              </div>

              {tab === 'bills' ? (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                  <BillsTable bills={(detail.bills || []).filter((b) => !b.is_void)} loading={false} onPrint={onPrintBill ? (b) => onPrintBill(b, detail) : undefined} />
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                  {khata.length === 0 ? (
                    <div className="py-12 text-center">
                      <Inbox className="w-10 h-10 mx-auto text-gray-400 mb-2" />
                      <p className="font-semibold">Koi entry nahi</p>
                      <p className="text-sm text-gray-700">no entries {range !== 'all' ? 'in these dates' : 'yet'}</p>
                    </div>
                  ) : (
                    <>
                      {/* desktop table */}
                      <table className="w-full text-[15px] hidden md:table">
                        <thead className="bg-gray-100 text-xs uppercase tracking-wide">
                          <tr>
                            {selectMode && (
                              <th className="pl-4 py-3 w-8">
                                <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-5 h-5 accent-rose-600" title="Sab select (filter ke hisab se)" />
                              </th>
                            )}
                            <th className="text-left px-4 py-3 font-bold">Date</th>
                            <th className="text-left px-4 py-3 font-bold">Entry</th>
                            <th className="text-left px-4 py-3 font-bold">Detail</th>
                            <th className="text-right px-4 py-3 font-bold">Amount</th>
                            <th className="text-right px-4 py-3 font-bold">Balance</th>
                            <th className="px-4 py-3" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {khata.map((s, i) => {
                            const k = entryKind(s);
                            const rb = balanceText(s.running_balance_type, s.running_balance);
                            return (
                              <tr key={`${s.voucher_id}-${i}`}
                                onClick={selectMode && s.voucher_id ? () => bulk.toggle(s.voucher_id) : undefined}
                                className={`group ${bulk.selected.has(s.voucher_id) && selectMode ? 'bg-rose-50' : 'hover:bg-gray-50'} ${selectMode ? 'cursor-pointer' : ''}`}>
                                {selectMode && (
                                  <td className="pl-4 py-3 align-top" onClick={(e) => e.stopPropagation()}>
                                    {s.voucher_id && <input type="checkbox" checked={bulk.selected.has(s.voucher_id)} onChange={() => bulk.toggle(s.voucher_id)} className="w-5 h-5 accent-rose-600" />}
                                  </td>
                                )}
                                <td className="px-4 py-3 whitespace-nowrap font-semibold">
                                  {formatDate(s.voucher_date)}
                                  {s.time && <span className="block text-xs font-normal text-gray-700">{new Date(s.time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>}
                                </td>
                                <td className="px-4 py-3"><span className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${k.cls}`}>{k.label}</span></td>
                                <td className="px-4 py-3">
                                  {withChallanLink(s.narration)}
                                  {!selectMode && <AttachChip voucherId={s.voucher_id} count={s.attachment_count} userId={userId} className="ml-1.5 align-middle"
                                    meta={{ voucher_no: s.voucher_no, date: s.voucher_date, amount: s.amount }} />}
                                  {selectMode && bulk.failMsgs[s.voucher_id] && <p className="text-xs font-bold text-rose-700 mt-0.5">✗ {bulk.failMsgs[s.voucher_id]}</p>}
                                </td>
                                <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap">₹{inr(s.amount)}</td>
                                <td className={`px-4 py-3 text-right font-bold whitespace-nowrap ${TONE_TEXT[rb.tone]}`}>
                                  ₹{inr(s.running_balance)} <span className="text-xs">{rb.short ? rb.short[0] : ''}</span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {s.voucher_id && !selectMode && (
                                    <button onClick={() => { if (!onEditEntry?.(s, detail)) setEditVoucherId(s.voucher_id); }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs font-bold hover:bg-blue-50 hover:border-blue-300 text-blue-800">
                                      <Pencil className="w-3.5 h-3.5" /> Edit
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>

                      {/* mobile cards */}
                      <div className="md:hidden divide-y divide-gray-100">
                        {khata.map((s, i) => {
                          const k = entryKind(s);
                          const rb = balanceText(s.running_balance_type, s.running_balance);
                          return (
                            <div key={`${s.voucher_id}-m-${i}`}
                              onTouchStart={() => pressStart(s.voucher_id)} onTouchEnd={pressEnd} onTouchMove={pressEnd}
                              onClick={selectMode && s.voucher_id ? () => bulk.toggle(s.voucher_id) : undefined}
                              className={`p-4 flex items-start gap-3 select-none ${selectMode && bulk.selected.has(s.voucher_id) ? 'bg-rose-50' : ''}`}>
                              {selectMode && s.voucher_id && (
                                <input type="checkbox" checked={bulk.selected.has(s.voucher_id)} readOnly className="w-5 h-5 mt-0.5 accent-rose-600 pointer-events-none" />
                              )}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${k.cls}`}>{k.label}</span>
                                  <span className="text-xs font-semibold">{formatDate(s.voucher_date)}</span>
                                </div>
                                <p className="text-sm mt-1 break-words">{withChallanLink(s.narration)}
                                  {!selectMode && <AttachChip voucherId={s.voucher_id} count={s.attachment_count} userId={userId} className="ml-1.5 align-middle !opacity-100"
                                    meta={{ voucher_no: s.voucher_no, date: s.voucher_date, amount: s.amount }} />}</p>
                                <p className={`text-xs font-bold mt-1 ${TONE_TEXT[rb.tone]}`}>Balance ₹{inr(s.running_balance)} {rb.short}</p>
                                {selectMode && bulk.failMsgs[s.voucher_id] && <p className="text-xs font-bold text-rose-700 mt-0.5">✗ {bulk.failMsgs[s.voucher_id]}</p>}
                              </div>
                              <div className="text-right">
                                <p className="text-lg font-extrabold">₹{inr(s.amount)}</p>
                                {s.voucher_id && !selectMode && (
                                  <button onClick={() => { if (!onEditEntry?.(s, detail)) setEditVoucherId(s.voucher_id); }} className="mt-1 text-xs font-bold text-blue-800 underline">Edit</button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
              {tab === 'khata' && selectMode && (
                <>
                  <div className="md:hidden flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-2">
                    <label className="flex items-center gap-2 text-sm font-bold">
                      <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-5 h-5 accent-rose-600" /> Sab select
                    </label>
                    <span className="text-xs">{selectedRows.length} / {selectable.length}</span>
                  </div>
                  <BulkSelectBar rows={selectedRows} bulk={bulk} entryLabel={(r) => entryKind(r).label} onClear={() => bulk.clear()} />
                </>
              )}
              <p className="text-xs text-gray-700">
                <b>L</b> = Lena hai (they owe us) · <b>D</b> = Dena hai (we owe them). Galat entry? <b>Edit</b> dabao — amount badlo ya delete karo.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {editVoucherId && (
        <EditVoucherModal
          voucherId={editVoucherId}
          userId={userId}
          onClose={() => setEditVoucherId(null)}
          onDone={() => { setEditVoucherId(null); refreshDetail(); }}
        />
      )}

      <LedgerEditModal
        isOpen={showEditDetails}
        onClose={() => setShowEditDetails(false)}
        ledger={detail?.ledger}
        balance={detail?.balance}
        userId={userId}
        advanced={canAdvanced}
        onSaved={(updated) => {
          setShowEditDetails(false);
          // patch header + left list now, refetch in the background
          setDetail((d) => (d ? { ...d, ledger: { ...d.ledger, ...updated } } : d));
          setList((l) => l.map((p) => (p.id === updated.id ? { ...p, name: updated.name, phone: updated.phone, description: updated.description } : p)));
          loadDetail(selectedId, true);
        }}
        onDeactivated={() => { setShowEditDetails(false); setSelectedId(null); setDetail(null); loadList(); }}
      />

      <AddPartyModal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        title={`Naya ${partyLabel}`}
        fields={addFields}
        onSubmit={async (values) => {
          const res = await createFn({ branch_id: branchId, ...values, created_by: userId });
          setShowAdd(false);
          customAlert(`${partyLabel} added`, 'success');
          loadList();
          if (res.data?.id) setSelectedId(res.data.id);
        }}
      />
    </div>
  );
}
