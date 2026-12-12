// Bills <-> bilties (challan-wise) API: /api/invoice/challans, /challan/{no}, /unbilled-bilties,
// /bilty-search, /pending-bills, /suggest-bilties, /{id}/link-bilty, /{id}/history
const API = 'https://api.movesure.io/api/invoice';

// Old backend sends these paths to /api/invoice/{id} ("invalid input syntax for type uuid") or 404s them
const isMissingRoute = (status, json) =>
  (status === 404 && /not found/i.test(json?.detail || '')) ||
  /invalid input syntax for type uuid/i.test(json?.message || '');

export const NOT_DEPLOYED = 'This feature needs the new invoice backend (bilty links). It is not live on the server yet.';

// Always resolves: { ok, status, data, json, message, notDeployed }
export async function req(path, { method = 'GET', body, params } = {}) {
  const qs = params ? `?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))}` : '';
  try {
    const res = await fetch(`${API}${path}${qs}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    let json = null;
    try { json = await res.json(); } catch { /* empty body */ }
    const notDeployed = isMissingRoute(res.status, json);
    return {
      ok: res.ok && json?.status !== 'error',
      status: res.status,
      data: json?.data,
      json: json || {},
      notDeployed,
      message: notDeployed ? NOT_DEPLOYED : (json?.message || json?.detail || (res.ok ? '' : `Server error ${res.status}`))
    };
  } catch (err) {
    return { ok: false, status: 0, data: null, json: {}, notDeployed: false, message: `Network error: ${err.message}` };
  }
}

export const getChallans = (params) => req('/challans', { params: { limit: 30, ...params } });
export const getChallan = (no) => req(`/challan/${encodeURIComponent(no)}`, { params: { with_suggestions: true } });
export const getUnbilled = (params) => req('/unbilled-bilties', { params: { limit: 300, ...params } });
export const searchBiltyByGr = (gr) => req('/bilty-search', { params: { gr_no: gr } });
export const getPendingBills = (params) => req('/pending-bills', { params: { with_suggestions: true, ...params } });
export const suggestBilties = (params) => req('/suggest-bilties', { params });
export const getHistory = (invoiceId) => req(`/${invoiceId}/history`);

export const linkBilty = (invoiceId, body) => req(`/${invoiceId}/link-bilty`, { method: 'POST', body: { fill_bilty_parties: true, ...body } });
// Move the bill from a lost / cancelled bilty to a new one: old link becomes MOVED (bill cancelled on old GR)
export const moveBilty = (invoiceId, linkId, body) =>
  req(`/${invoiceId}/link-bilty/${linkId}/move`, { method: 'POST', body: { fill_bilty_parties: true, clear_old_bilty_parties: false, ...body } });

// Bill PDF was printed / downloaded: marks its active bilty links (404 = no active link, e.g. advance bill: ignore)
export const markDownloaded = (invoiceId, { by, linkId, isDownloaded = true } = {}) =>
  req(`/${invoiceId}/downloaded`, { method: 'POST', body: { downloaded_by: by || undefined, link_id: linkId || undefined, is_downloaded: isDownloaded } });

export const unlinkBilty = (invoiceId, linkId, { by, reason } = {}) =>
  req(`/${invoiceId}/link-bilty/${linkId}`, { method: 'DELETE', params: { unlinked_by: by, reason } });

// { station_bilty_id } for a manual bilty, { bilty_id } for a regular one
export const biltyRef = (b) => (b?.station_bilty_id ? { station_bilty_id: b.station_bilty_id } : b?.bilty_id ? { bilty_id: b.bilty_id } : { gr_no: b?.gr_no, source: b?.source });

// "RAJAN" + 3 packages -> "RAJAN/3"
export const marksWithPkg = (marks, pkg) => {
  const m = String(marks || '').trim();
  if (!m || m.includes('/') || !Number(pkg)) return m;
  return `${m}/${Number(pkg)}`;
};

export const fmtDate = (d) => { if (!d) return ''; try { return new Date(d).toLocaleDateString('en-GB'); } catch { return d; } };
export const fmtDateTime = (d) => { if (!d) return ''; try { return new Date(d).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }); } catch { return d; } };
export const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const iso = (d) => d.toISOString().slice(0, 10);
export const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
