// Print a bill without opening the preview window.
// Normal Chrome still shows its own print dialog. Chrome started with --kiosk-printing
// sends the job straight to the default printer (see docs in app/invoice/README.md, section 6).
import { getTemplate, resolveTemplate } from './templates';

const API = 'https://api.movesure.io/api/invoice';
const tenantCache = {};

async function getJson(url) {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status === 'error') throw new Error(j.message || `Server error ${r.status}`);
  return j.data;
}

// Same data the invoice view page prints: bill + firm bank details + the firm's template
export async function loadBillForPrint(invoiceId) {
  const bill = await getJson(`${API}/${invoiceId}`);
  let tenant = null;
  if (bill.tenant_id) {
    tenant = tenantCache[bill.tenant_id] || await getJson(`${API}/tenants/${bill.tenant_id}`).catch(() => null);
    if (tenant) tenantCache[bill.tenant_id] = tenant;
  }
  return {
    ...bill,
    print_template: resolveTemplate(bill, tenant),
    pvt_marks: bill.pvt_marks || bill.line_items?.[0]?.pvt_marks || '',
    bank_name: tenant?.bank_name || '',
    bank_account_no: tenant?.bank_account_no || '',
    bank_ifsc: tenant?.bank_ifsc || '',
    bank_branch: tenant?.bank_branch || '',
    upi_id: tenant?.upi_id || '',
  };
}

// Send a PDF blob URL to the printer through a hidden iframe. Resolves after print() was called.
export function printPdfUrl(url) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.src = url;
    frame.onload = () => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        resolve();
      } catch (err) {
        window.open(url, '_blank'); // browser blocked printing from the frame: open the PDF instead
        reject(err);
      }
      setTimeout(() => frame.remove(), 60000); // keep it alive until the print job has spooled
    };
    document.body.appendChild(frame);
  });
}

// Load -> render in the firm's template -> print. Returns the template used.
export async function printBillDirect(invoiceId, { showQr = true } = {}) {
  const data = await loadBillForPrint(invoiceId);
  const pdf = await getTemplate(data.print_template).render(data, { showQr });
  await printPdfUrl(URL.createObjectURL(pdf.output('blob')));
  return data.print_template;
}
