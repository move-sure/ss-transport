'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Paperclip, X, Loader2, Plus, Camera, Trash2, FileText, ChevronLeft, ChevronRight, Pencil, Check } from 'lucide-react';
import { attachmentsApi } from './api';
import { formatINR, formatDate } from './helpers';
import { customAlert } from '@/components/common/alert-system';

/*
 * Optional bill photos / PDFs on a transaction (voucher).
 *   <AttachChip voucherId count userId meta onChanged />  — tiny 📎 button for any ledger row
 * Files live in Supabase bucket "bill"; an image added once shows on the entry in every ledger it touches.
 */

const MAX_MB = 10;
const OK_TYPES = /^(image\/(jpeg|jpg|png|webp|heic|heif)|application\/pdf)$/i;

// Phone photos > ~2 MB → JPEG, max side 1600px, quality 0.8
async function shrink(file) {
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type) || file.size < 2 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch (_) {
    return file;
  }
}

/** Small 📎 button: faint when empty (visible on row hover), a count chip when there are files. */
export function AttachChip({ voucherId, count = 0, userId, meta, onChanged, className = '' }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(Number(count) || 0);
  useEffect(() => { setN(Number(count) || 0); }, [count]);
  if (!voucherId) return null;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title={n ? `${n} attachment${n > 1 ? 's' : ''}` : 'Photo / bill jodo (optional)'}
        className={n
          ? `inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold hover:bg-sky-100 ${className}`
          : `inline-flex items-center p-1 rounded-md text-gray-400 opacity-40 group-hover:opacity-100 hover:text-sky-700 hover:bg-sky-50 ${className}`}>
        <Paperclip className="w-3.5 h-3.5" />{n > 0 && n}
      </button>
      {open && (
        <AttachmentsModal voucherId={voucherId} userId={userId} meta={meta}
          onClose={() => setOpen(false)}
          onCount={(c) => { if (c !== n) { setN(c); onChanged?.(c); } }} />
      )}
    </>
  );
}

export default function AttachmentsModal({ voucherId, userId, meta = {}, onClose, onCount }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState(null);
  const [caption, setCaption] = useState('');
  const [view, setView] = useState(null);           // index into images for the full-screen viewer
  const [editing, setEditing] = useState(null);     // { id, text }
  const fileRef = useRef(null);
  const camRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await attachmentsApi.list(voucherId);
      setData(res.data);
      onCount?.(Number(res.data?.count) || 0);
    } catch (err) {
      setError(err.message || 'Load nahi hua');
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voucherId]);
  useEffect(() => { load(); }, [load]);

  const list = data?.attachments || [];
  const images = list.filter((a) => a.is_image);

  const pick = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const bad = files.find((f) => !OK_TYPES.test(f.type) && !/\.(heic|heif)$/i.test(f.name));
    if (bad) { setError(`${bad.name}: sirf photo (jpg / png / webp / heic) ya PDF`); return; }
    if (files.length > 10) { setError('Ek baar mein 10 file tak'); return; }
    setError(null);
    setUploading(files.length);
    try {
      const ready = await Promise.all(files.map(shrink));
      const big = ready.find((f) => f.size > MAX_MB * 1024 * 1024);
      if (big) throw new Error(`${big.name}: ${MAX_MB} MB se badi hai`);
      await attachmentsApi.upload(voucherId, ready, { caption: caption.trim() || undefined, userId });
      setCaption('');
      customAlert(`${files.length} file jud gayi`, 'success');
      await load();
    } catch (err) {
      setError(err.status === 409 ? 'Cancelled entry par photo nahi jud sakti' : (err.message || 'Upload nahi hua'));
    } finally {
      setUploading(0);
      if (fileRef.current) fileRef.current.value = '';
      if (camRef.current) camRef.current.value = '';
    }
  };

  const remove = async (a) => {
    if (!window.confirm('Ye file hatayein?')) return;
    try {
      await attachmentsApi.remove(voucherId, a, userId);
      await load();
    } catch (err) {
      setError(err.message || 'Hata nahi saka');
    }
  };

  const saveCaption = async () => {
    try {
      await attachmentsApi.caption(voucherId, editing.id, editing.text.trim());
      setEditing(null);
      await load();
    } catch (err) {
      setError(err.message || 'Caption save nahi hua');
    }
  };

  const title = [meta.voucher_no || data?.voucher_no, meta.date && formatDate(meta.date), meta.amount != null && `₹${formatINR(meta.amount)}`].filter(Boolean).join(' · ');

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onClick={onClose}>
      <div className="bg-white text-black rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Paperclip className="w-5 h-5 text-sky-700 flex-shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold truncate">{title || 'Attachments'}</h3>
              <p className="text-xs">Bill photo / receipt / PDF (optional){meta.narration ? ` · ${meta.narration}` : ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm font-semibold rounded-lg px-3 py-2">{error}</div>}

          {loading ? (
            <div className="py-8 text-center"><Loader2 className="w-6 h-6 mx-auto animate-spin text-sky-600" /></div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {list.map((a) => (
                <div key={a.id || a.path} className="group/att relative">
                  {a.is_image ? (
                    <button onClick={() => setView(images.indexOf(a))} className="block w-full aspect-square rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.url} alt={a.caption || a.file_name} className="w-full h-full object-cover" loading="lazy" />
                    </button>
                  ) : (
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center justify-center w-full aspect-square rounded-xl border border-gray-200 bg-rose-50 text-rose-700">
                      <FileText className="w-8 h-8" /><span className="text-[10px] font-extrabold mt-1">PDF</span>
                    </a>
                  )}
                  <button onClick={() => remove(a)} title="Hatao"
                    className="absolute top-1 right-1 p-1 rounded-full bg-white/90 border border-gray-200 text-rose-700 opacity-0 group-hover/att:opacity-100 sm:opacity-0 max-sm:opacity-100">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  {editing?.id === a.id ? (
                    <div className="mt-1 flex gap-1">
                      <input autoFocus value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} maxLength={300}
                        onKeyDown={(e) => { if (e.key === 'Enter') saveCaption(); if (e.key === 'Escape') setEditing(null); }}
                        className="min-w-0 flex-1 px-1.5 py-0.5 border border-gray-300 rounded text-[11px]" />
                      <button onClick={saveCaption} className="p-0.5 text-emerald-700"><Check className="w-3.5 h-3.5" /></button>
                    </div>
                  ) : (
                    <p className="mt-1 text-[11px] truncate flex items-center gap-1" title={a.caption || a.file_name}>
                      <span className="truncate">{a.caption || a.file_name}</span>
                      {data?.db_ready && a.id && (
                        <button onClick={() => setEditing({ id: a.id, text: a.caption || '' })} className="opacity-50 hover:opacity-100"><Pencil className="w-3 h-3" /></button>
                      )}
                    </p>
                  )}
                </div>
              ))}

              {/* add tile */}
              <button onClick={() => fileRef.current?.click()} disabled={!!uploading}
                className="flex flex-col items-center justify-center w-full aspect-square rounded-xl border-2 border-dashed border-gray-300 text-gray-600 hover:border-sky-400 hover:text-sky-700 disabled:opacity-60">
                {uploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Plus className="w-6 h-6" />}
                <span className="text-[11px] font-bold mt-1">{uploading ? `${uploading} upload…` : 'Photo / PDF'}</span>
              </button>
            </div>
          )}

          {!loading && list.length === 0 && !uploading && <p className="text-xs text-gray-600">Abhi koi file nahi. Bill ki photo ya PDF jod sakte ho.</p>}

          <div className="flex items-center gap-2 flex-wrap">
            <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} placeholder="Caption (optional) — e.g. Toll receipt"
              className="flex-1 min-w-[180px] px-3 py-2 border border-gray-300 rounded-lg text-sm text-black" />
            <button onClick={() => camRef.current?.click()} disabled={!!uploading}
              className="sm:hidden inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 text-sm font-bold"><Camera className="w-4 h-4" /> Camera</button>
          </div>
          <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => pick(e.target.files)} />
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files)} />
          <p className="text-[11px] text-gray-600">jpg / png / webp / heic / pdf · 10 MB tak · badi photo apne aap chhoti ho jaati hai</p>
        </div>
      </div>

      {/* full-screen image viewer */}
      {view != null && images[view] && (
        <div className="fixed inset-0 z-[80] bg-black/95 flex items-center justify-center" onClick={(e) => { e.stopPropagation(); setView(null); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={images[view].url} alt="" className="max-w-[95vw] max-h-[88vh] object-contain" onClick={(e) => e.stopPropagation()} />
          <p className="absolute bottom-4 left-0 right-0 text-center text-white text-sm">{images[view].caption || images[view].file_name} · {view + 1}/{images.length}</p>
          <button onClick={() => setView(null)} className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white"><X className="w-6 h-6" /></button>
          {images.length > 1 && (
            <>
              <button onClick={(e) => { e.stopPropagation(); setView((v) => (v - 1 + images.length) % images.length); }} className="absolute left-3 p-3 rounded-full bg-white/10 text-white"><ChevronLeft className="w-7 h-7" /></button>
              <button onClick={(e) => { e.stopPropagation(); setView((v) => (v + 1) % images.length); }} className="absolute right-3 p-3 rounded-full bg-white/10 text-white"><ChevronRight className="w-7 h-7" /></button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
