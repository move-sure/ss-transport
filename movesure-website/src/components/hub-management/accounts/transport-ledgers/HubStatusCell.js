'use client';

import { useState, useRef, useEffect } from 'react';
import { Loader2, Check, Warehouse, PackageMinus, XCircle, MoreHorizontal, History, X, Truck, Pencil, Repeat } from 'lucide-react';
import { hubApi } from '../api';
import { HUB_STATUS, hubText } from './shared';
import TransportPicker from './TransportPicker';

/**
 * Status cell for one bilty on the hub unloading table.
 * save(items) → parent calls POST /hub/status (so one place handles results / reload).
 *   Pending → quick buttons: Crossing ✓ · Godown · Short · Nahi aaya · ⋯ (Godown se delivery, Clear)
 *   Marked  → coloured badge; click to change / add remark / history.
 */
export default function HubStatusCell({ row, busy, save, compact = false, local = false }) {
  const h = row.hub || {};
  const key = h.status || 'pending';
  const [menu, setMenu] = useState(false);
  const [shortOpen, setShortOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [changeTransport, setChangeTransport] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const boxRef = useRef(null);
  const menuRef = useRef(null);

  // the menu is position:fixed so the scrolling table can't clip it
  const openMenu = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = 240;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    const below = window.innerHeight - r.bottom > 320;
    setPos(below ? { top: r.bottom + 4, left } : { bottom: window.innerHeight - r.top + 4, left });
    setMenu((m) => !m);
  };
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target) && !boxRef.current?.contains(e.target)) setMenu(false); };
    const onScroll = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', onScroll, true);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('scroll', onScroll, true); };
  }, [menu]);

  const suggestedId = row.assigned ? null : row.suggested?.transport_id;
  const crossing = () => {
    setMenu(false);
    if (row.assigned) return save([{ gr_no: row.gr_no, status: 'crossing_done' }]);
    if (suggestedId) return save([{ gr_no: row.gr_no, status: 'crossing_done', transport_id: suggestedId }]);
    setPickOpen(true);
  };
  const simple = (status, extra = {}) => { setMenu(false); return save([{ gr_no: row.gr_no, status, ...extra }]); };

  const btn = 'inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-extrabold whitespace-nowrap disabled:opacity-50';

  return (
    <div ref={boxRef} className="relative">
      {busy ? (
        <span className="inline-flex items-center gap-1 text-xs font-semibold"><Loader2 className="w-4 h-4 animate-spin" /> Saving…</span>
      ) : key === 'pending' ? (
        <div className="flex flex-wrap items-center gap-1">
          {local ? (
            <button onClick={() => simple('in_godown')} className={`${btn} bg-blue-600 text-white border-blue-600 hover:bg-blue-700`} title="Kanpur bilty — godown mein aa gayi">
              <Check className="w-3.5 h-3.5" /> Godown mein
            </button>
          ) : (
            <>
              <button onClick={crossing} className={`${btn} bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700`}
                title={suggestedId ? `Crossing done → ${row.suggested?.transport_name}` : 'Transport chuno'}>
                <Check className="w-3.5 h-3.5" /> Crossing
              </button>
              <button onClick={() => simple('in_godown')} className={`${btn} bg-white border-blue-300 text-blue-800 hover:bg-blue-50`}><Warehouse className="w-3.5 h-3.5" />{!compact && ' Godown'}</button>
            </>
          )}
          <button onClick={() => setShortOpen(true)} className={`${btn} bg-white border-amber-300 text-amber-900 hover:bg-amber-50`}><PackageMinus className="w-3.5 h-3.5" />{!compact && ' Short'}</button>
          <button onClick={() => simple('not_received')} className={`${btn} bg-white border-rose-300 text-rose-800 hover:bg-rose-50`}><XCircle className="w-3.5 h-3.5" />{!compact && ' Nahi aaya'}</button>
          <button onClick={openMenu} className={`${btn} bg-white border-gray-300 hover:bg-gray-50`}><MoreHorizontal className="w-3.5 h-3.5" /></button>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-1">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-extrabold max-w-[210px] ${HUB_STATUS[key]?.badge || ''}`}>
              <span className="truncate">{hubText(h)}</span>
              {h.derived && <span className="font-normal opacity-80">(auto)</span>}
            </span>
            <button onClick={openMenu} title="Status badlo"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-gray-300 bg-white text-[11px] font-bold hover:bg-gray-50">
              <Pencil className="w-3 h-3" /> Badlo
            </button>
          </div>
          {h.remark && <p className="text-[11px] italic mt-0.5 max-w-[230px] truncate" title={h.remark}>&quot;{h.remark}&quot;</p>}
        </div>
      )}

      {/* change menu */}
      {menu && (
        <div ref={menuRef} style={{ position: 'fixed', ...pos, width: 240 }} className="z-[60] bg-white text-black border border-gray-200 rounded-xl shadow-2xl py-1 text-sm">
          <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-600 border-b border-gray-100">GR {row.gr_no} · status badlo</p>
          {key !== 'crossing_done' && !local && <MenuItem onClick={crossing} icon={Check} cls="text-emerald-800">Crossing done{suggestedId ? ` → ${row.suggested?.transport_name}` : '…'}</MenuItem>}
          {key === 'crossing_done' && !local && <MenuItem onClick={() => { setMenu(false); setChangeTransport(true); }} icon={Repeat} cls="text-emerald-800">Transport badlo…</MenuItem>}
          {key !== 'in_godown' && <MenuItem onClick={() => simple('in_godown')} icon={Warehouse} cls="text-blue-800">Godown mein hai</MenuItem>}
          {key !== 'short' && <MenuItem onClick={() => { setMenu(false); setShortOpen(true); }} icon={PackageMinus} cls="text-amber-900">Short…</MenuItem>}
          {key !== 'not_received' && <MenuItem onClick={() => simple('not_received')} icon={XCircle} cls="text-rose-800">Nahi aaya</MenuItem>}
          {key !== 'delivered_from_godown' && <MenuItem onClick={() => simple('delivered_from_godown')} icon={Truck}>Godown se delivery</MenuItem>}
          {key !== 'pending' && <MenuItem onClick={() => { setMenu(false); setRemarkOpen(true); }} icon={MoreHorizontal}>Remark likho</MenuItem>}
          <MenuItem onClick={() => { setMenu(false); setHistoryOpen(true); }} icon={History}>History</MenuItem>
          {key !== 'pending' && <MenuItem onClick={() => simple(null)} icon={X} cls="text-gray-700">Clear (pending)</MenuItem>}
        </div>
      )}

      {pickOpen && (
        <Popover title="Crossing done → kis transport ko?" onClose={() => setPickOpen(false)}>
          <TransportPicker label={null} value={null} stationCityId={row.station_city_id} placeholder="Transport chuno"
            onChange={(o) => { setPickOpen(false); save([{ gr_no: row.gr_no, status: 'crossing_done', transport_id: o.transport_id || o.id }]); }} />
          <p className="text-xs mt-2">Sirf {row.station || 'is station'} ke transport dikhte hain.</p>
        </Popover>
      )}
      {changeTransport && (
        <Popover title={`GR ${row.gr_no} — naya transport`} onClose={() => setChangeTransport(false)}>
          <TransportPicker label={null} value={null} stationCityId={row.station_city_id} placeholder="Transport chuno"
            onChange={(o) => { setChangeTransport(false); save([{ gr_no: row.gr_no, status: 'crossing_done', transport_id: o.transport_id || o.id }]); }} />
          <p className="text-xs mt-2">Abhi: <b>{h.transport_name || row.assigned?.ledger_name || '-'}</b>. Ledger mein post hai to pehle wahan se hataya jayega.</p>
        </Popover>
      )}
      {shortOpen && <ShortPopover row={row} onClose={() => setShortOpen(false)} onSave={(n, remark) => { setShortOpen(false); save([{ gr_no: row.gr_no, status: 'short', received_packages: n, remark: remark || undefined }]); }} />}
      {remarkOpen && (
        <RemarkPopover initial={h.remark || ''} onClose={() => setRemarkOpen(false)}
          onSave={(remark) => {
            setRemarkOpen(false);
            const item = { gr_no: row.gr_no, status: key, remark };
            if (key === 'short') item.received_packages = h.received_packages;
            if (key === 'crossing_done' && h.transport_id) item.transport_id = h.transport_id;
            save([item]);
          }} />
      )}
      {historyOpen && <HistoryModal gr={row.gr_no} onClose={() => setHistoryOpen(false)} />}
    </div>
  );
}

function MenuItem({ onClick, icon: Icon, cls = '', children }) {
  return (
    <button onClick={onClick} className={`w-full text-left px-3 py-2 hover:bg-gray-50 flex items-center gap-2 font-semibold ${cls}`}>
      <Icon className="w-4 h-4 flex-shrink-0" /> <span className="truncate">{children}</span>
    </button>
  );
}

function Popover({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 sm:p-4" onClick={onClose}>
      <div className="bg-white text-black rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-base font-extrabold">{title}</h4>
          <button onClick={onClose} className="p-1 rounded-full hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ShortPopover({ row, onClose, onSave }) {
  const total = Number(row.packages ?? row.hub?.total_packages) || 0;
  const [n, setN] = useState(row.hub?.received_packages ?? '');
  const [remark, setRemark] = useState(row.hub?.remark || '');
  const val = Number(n);
  const bad = n === '' || Number.isNaN(val) || val < 0 || (total && val > total - 1);
  return (
    <Popover title={`Short — GR ${row.gr_no}`} onClose={onClose}>
      <label className="block text-sm font-bold mb-1">Kitne aaye? <span className="font-normal">(how many came?)</span></label>
      <div className="flex items-center gap-2">
        <input type="number" min="0" max={total ? total - 1 : undefined} autoFocus value={n} onChange={(e) => setN(e.target.value)}
          className="w-28 px-3 py-2.5 border-2 border-amber-300 rounded-xl text-2xl font-extrabold text-black text-center" />
        <span className="text-xl font-bold">/ {total || '?'}</span>
        {!bad && total > 0 && <span className="text-sm font-bold text-amber-800">{total - val} short</span>}
      </div>
      {bad && n !== '' && <p className="text-xs font-bold text-rose-700 mt-1">0 se {total ? total - 1 : '…'} ke beech daalo</p>}
      <label className="block text-sm font-bold mt-3 mb-1">Remark <span className="font-normal">(optional)</span></label>
      <input value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="e.g. 2 carton Aligarh mein"
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
      <button disabled={bad} onClick={() => onSave(val, remark.trim())}
        className="mt-4 w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold disabled:opacity-50">Save short</button>
    </Popover>
  );
}

function RemarkPopover({ initial, onClose, onSave }) {
  const [remark, setRemark] = useState(initial);
  return (
    <Popover title="Remark" onClose={onClose}>
      <textarea rows={3} autoFocus value={remark} onChange={(e) => setRemark(e.target.value)}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-black" placeholder="e.g. Aligarh se nahi aaya" />
      <button onClick={() => onSave(remark.trim())} className="mt-3 w-full py-3 rounded-xl bg-gray-900 text-white font-extrabold">Save remark</button>
    </Popover>
  );
}

export function HistoryModal({ gr, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    hubApi.history(gr)
      .then((res) => { const d = res.data; setRows(Array.isArray(d) ? d : d?.rows || d?.history || []); })
      .catch((err) => setError(err.message || 'Load nahi hua'));
  }, [gr]);
  const lbl = (s) => (s ? HUB_STATUS[s]?.label || s : 'Pending');
  return (
    <Popover title={`History — GR ${gr}`} onClose={onClose}>
      {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
      {!rows && !error && <Loader2 className="w-6 h-6 mx-auto animate-spin" />}
      {rows && rows.length === 0 && <p className="text-sm">Koi badlav nahi (no changes yet)</p>}
      {rows && rows.length > 0 && (
        <ol className="space-y-2 max-h-80 overflow-y-auto">
          {rows.map((r, i) => (
            <li key={r.id || i} className="border-l-4 border-gray-300 pl-3">
              <p className="text-sm font-bold">{lbl(r.old_status)} → {lbl(r.new_status)}</p>
              <p className="text-xs">
                {[r.transport_name, r.received_packages != null && `${r.received_packages} pkg`, r.remark && `"${r.remark}"`].filter(Boolean).join(' · ')}
              </p>
              <p className="text-[11px] text-gray-600">
                {r.updated_by_name || r.changed_by_name || r.user_name || ''} {r.changed_at || r.created_at ? new Date(r.changed_at || r.created_at).toLocaleString('en-IN') : ''}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Popover>
  );
}
