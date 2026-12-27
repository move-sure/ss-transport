'use client';

import { useState, useCallback } from 'react';
import { ledgerApi } from './api';

/**
 * Select-and-delete many khata entries.
 * Uses POST /vouchers/bulk-cancel ({ voucher_ids, reason, cancelled_by, dry_run }).
 * Until that endpoint is deployed it falls back to cancelling one by one
 * (payments first, bills last — same order the backend uses).
 *
 * rows: khata statement rows ({ voucher_id, voucher_no, voucher_type, amount, voucher_date, bill_allocation_type })
 */

const isBill = (r) => r.bill_allocation_type === 'new_ref' || r.voucher_type === 'sales' || r.voucher_type === 'purchase';

const baseResult = (r) => ({
  voucher_id: r.voucher_id, voucher_no: r.voucher_no, voucher_type: r.voucher_type,
  amount: r.amount, voucher_date: r.voucher_date,
});

// The API answers 400 when nothing could be cancelled, but still sends results.
async function callBulk(body) {
  try {
    return await ledgerApi.vouchers.bulkCancel(body);
  } catch (err) {
    if (err.json?.results) return err.json;
    throw err;
  }
}

function summarise(results, dryRun) {
  const ok = results.filter((r) => r.status === 'success' || r.status === 'ok');
  const failed = results.filter((r) => r.status === 'error').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  const total = results.length;
  return {
    status: ok.length ? 'success' : 'error',
    dry_run: dryRun,
    cancelled: ok.length, failed, skipped,
    total_amount: ok.reduce((s, r) => s + (Number(r.amount) || 0), 0),
    message: `${ok.length} of ${total} entries ${dryRun ? 'can be ' : ''}cancelled${failed ? `, ${failed} failed` : ''}${skipped ? `, ${skipped} skipped` : ''}`,
    results,
  };
}

let bulkMissing = false; // remembered once the endpoint 404s as "not deployed"

export function useBulkDelete({ userId, onDone } = {}) {
  const [selected, setSelected] = useState(() => new Set());
  const [failMsgs, setFailMsgs] = useState({}); // voucher_id → message (after a run)

  const toggle = useCallback((id) => {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }, []);
  const clear = useCallback(() => { setSelected(new Set()); setFailMsgs({}); }, []);

  /** dry run → what would happen (for the confirm sheet) */
  const preview = useCallback(async (rows) => {
    const ids = rows.map((r) => r.voucher_id);
    if (!bulkMissing) {
      try {
        return await callBulk({ voucher_ids: ids, cancelled_by: userId, dry_run: true, reason: 'preview' });
      } catch (err) {
        if (!err.notDeployed) throw err;
        bulkMissing = true;
      }
    }
    // Fallback: no server preview — list them as "will try"
    const res = summarise(rows.map((r) => ({ ...baseResult(r), status: 'ok', message: '' })), true);
    res.fallback = true;
    return res;
  }, [userId]);

  /** really cancel */
  const run = useCallback(async (rows, reason) => {
    const ids = rows.map((r) => r.voucher_id);
    let res;
    if (!bulkMissing) {
      try {
        res = await callBulk({ voucher_ids: ids, cancelled_by: userId, reason, dry_run: false });
      } catch (err) {
        if (!err.notDeployed) throw err;
        bulkMissing = true;
      }
    }
    if (!res) {
      // Fallback: one by one, payments first, bills last
      const ordered = [...rows].sort((a, b) => Number(isBill(a)) - Number(isBill(b)));
      const results = [];
      for (const r of ordered) {
        try {
          await ledgerApi.vouchers.cancel(r.voucher_id, { cancelled_by: userId, reason });
          results.push({ ...baseResult(r), status: 'success', message: `Voucher ${r.voucher_no} cancelled` });
        } catch (err) {
          const already = /already cancel/i.test(err.message || '');
          results.push({ ...baseResult(r), status: already ? 'skipped' : 'error', message: err.message || 'Failed' });
        }
      }
      res = summarise(results, false);
    }
    const failed = (res.results || []).filter((r) => r.status === 'error');
    setSelected(new Set(failed.map((r) => r.voucher_id)));
    setFailMsgs(Object.fromEntries(failed.map((r) => [r.voucher_id, r.message])));
    onDone?.(res);
    return res;
  }, [userId, onDone]);

  return { selected, setSelected, toggle, clear, failMsgs, preview, run };
}
