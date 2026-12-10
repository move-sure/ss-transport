// Moves SS MOVESECURE LOGISTICS e-way bills to S S TRANSPORT CORPORATION (changes the transporter on the EWB)
const API = 'https://api.movesure.io';
const TIMEOUT_MS = 120000; // a full challan can take up to a minute

async function post(path, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    let data;
    try { data = await res.json(); } catch { data = null; }
    if (!data) return { status: 'error', message: `Server returned ${res.status}` };
    return data; // 200 / 400 / 404 all carry a body; check data.status
  } catch (err) {
    return { status: 'error', message: err.name === 'AbortError' ? 'Request timed out' : err.message };
  } finally {
    clearTimeout(t);
  }
}

export const cleanEwb = (n) => String(n || '').replace(/\D/g, '');

// Whole challan. dryRun = true only lists what would be transferred.
export function transferChallanEwbs(challanNo, dryRun = false) {
  return post('/api/ewaybill/transfer-challan-to-ss-transport', { challan_no: String(challanNo), dry_run: dryRun });
}

// One or more EWB numbers. Always returns { status, message, results: [...] }.
export async function transferEwbNumbers(numbers) {
  const list = [...new Set((numbers || []).map(cleanEwb).filter((n) => n.length === 12))];
  if (!list.length) return { status: 'success', message: 'Nothing to transfer', results: [] };
  const data = await post('/api/ewaybill/transfer-to-ss-transport',
    list.length === 1 ? { eway_bill_number: list[0] } : { eway_bill_numbers: list });
  if (Array.isArray(data.results)) return data;
  // single-number response: wrap it in the list shape
  return { status: data.status, message: data.message, results: [{ ...data, eway_bill_number: data.eway_bill_number || list[0] }] };
}

// Portal error codes, as the user should see them. kind: 'skip' (grey) or 'error' (red)
export function describeFailure(message) {
  const m = String(message || '');
  if (/\b338\b/.test(m)) return { kind: 'skip', text: 'Already transferred / not allowed' };
  if (/\b281\b/.test(m)) return { kind: 'error', text: 'E-way bill expired; generate a new one' };
  if (/\b325\b/.test(m)) return { kind: 'skip', text: 'Not an SS Movesecure e-way bill' };
  return { kind: 'error', text: m || 'Transfer failed' };
}
