// Invoice print templates. The template for a bill comes from the API (bill.print_template):
// bill override -> firm (invoice_tenants.print_template) -> 'template1'.
// To add one: create templates/template3.js exporting `render(data, { showQr })` and add it below.
import { generateInvoicePDF } from './template1';
import { generateInvoicePDFModern } from './template2';

export const TEMPLATES = {
  template1: { label: 'Template 1 (classic)', render: (data, opts) => generateInvoicePDF(data, opts) },
  template2: { label: 'Template 2 (modern)', render: (data, opts) => generateInvoicePDFModern(data, opts) },
};

export const DEFAULT_TEMPLATE = 'template1';
export const templateLabel = (name) => (TEMPLATES[name] || TEMPLATES[DEFAULT_TEMPLATE]).label;

// unknown / empty name -> template1
export function getTemplate(name) {
  return TEMPLATES[name] || TEMPLATES[DEFAULT_TEMPLATE];
}

// Template a bill prints in: what the API resolved, else the bill override, else the firm, else template1
export function resolveTemplate(bill, tenant) {
  const pick = [bill?.print_template, bill?.print_template_override, tenant?.print_template].find((t) => t && TEMPLATES[t]);
  return pick || DEFAULT_TEMPLATE;
}
