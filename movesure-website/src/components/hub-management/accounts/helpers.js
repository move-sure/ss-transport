// Local-date string (YYYY-MM-DD) — never round-trip through toISOString(),
// which shifts to UTC and can land on the wrong day for evening IST users.
export function todayLocalDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatINR(amount) {
  const n = Number(amount) || 0;
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDate(dateStr) {
  if (!dateStr) return '-';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  return `${d}/${m}/${y}`;
}

export function isOverdue(dueDate, isSettled) {
  if (!dueDate || isSettled) return false;
  return dueDate < todayLocalDate();
}

// Accounting Dr/Cr labels (the API sends/receives 'dr'/'cr').
// FLOW_LABEL = column / entry side, OWES_* = which side a balance is on.
export const FLOW_LABEL = { dr: 'Debit (Dr)', cr: 'Credit (Cr)' };
export const OWES_LABEL = { dr: 'Dr', cr: 'Cr' };
export const OWES_SHORT = { dr: 'Dr', cr: 'Cr' };

export const NATURE_BADGE = {
  asset: 'bg-blue-50 text-blue-700 border-blue-200',
  liability: 'bg-rose-50 text-rose-700 border-rose-200',
  income: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  expense: 'bg-amber-50 text-amber-700 border-amber-200',
  equity: 'bg-purple-50 text-purple-700 border-purple-200',
};

export function flattenGroups(tree, depth = 0, out = []) {
  for (const node of tree || []) {
    out.push({ ...node, depth });
    if (node.children?.length) flattenGroups(node.children, depth + 1, out);
  }
  return out;
}

// ─── Simple mode (daily screens): plain words instead of Dr / Cr ────────────
// Green = we receive money (Lena hai), red = we pay (Dena hai).

/** ₹ with Indian commas, no forced decimals: 182300 → "1,82,300". */
export function inr(amount) {
  const n = Number(amount) || 0;
  return n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export const TONE_TEXT = { green: 'text-emerald-700', red: 'text-rose-700', muted: 'text-gray-700' };
export const TONE_BG = {
  green: 'bg-emerald-50 border-emerald-200',
  red: 'bg-rose-50 border-rose-200',
  muted: 'bg-gray-50 border-gray-200',
};

/** type: 'dr' | 'cr' from the API. */
export function balanceText(type, amount) {
  if (!Number(amount)) return { text: 'Hisab barabar', sub: 'all settled', tone: 'muted', short: '' };
  return type === 'dr'
    ? { text: `Lena hai ₹${inr(amount)}`, sub: 'they owe us', tone: 'green', short: 'Lena' }
    : { text: `Dena hai ₹${inr(amount)}`, sub: 'we owe them', tone: 'red', short: 'Dena' };
}

/** Common API errors → plain words. */
export function friendlyError(message) {
  const m = String(message || '');
  if (/not balanced/i.test(m)) return 'Amount galat hai, dobara check karo (amount is wrong)';
  if (/branch_id/i.test(m)) return 'Branch chuno (choose a branch)';
  if (/failed to fetch|network/i.test(m)) return 'Internet / server se connect nahi hua, dobara try karo';
  return m || 'Kuch galat hua, dobara try karo';
}

/** Open bills going the given way ('receivable' | 'payable'), oldest first. */
export function openBillsFor(bills, direction) {
  return (bills || [])
    .filter((b) => !b.is_settled && !b.is_void && Number(b.balance_amount) > 0)
    .filter((b) => (b.direction || (b.entry_type === 'dr' ? 'receivable' : 'payable')) === direction)
    .sort((a, b) => String(a.reference_date || a.created_at || '').localeCompare(String(b.reference_date || b.created_at || '')));
}
