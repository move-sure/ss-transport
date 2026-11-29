// HSN / SAC summary for the invoice PDFs: one row per unique HSN code (and GST rate),
// with taxable value and taxes added up. 4 items with HSN 8302 @18% -> one 8302 row.
// The same HSN at two different GST rates stays as two rows, since each rate is taxed separately.
export function hsnSummary(lineItems = []) {
  const groups = new Map();
  lineItems.forEach((item) => {
    const hsn = String(item.hsn_sac_code || '').trim();
    const rate = Number(item.gst_rate || 0);
    const key = `${hsn.toUpperCase()}|${rate}`;
    const g = groups.get(key) || { hsn_sac_code: hsn, gst_rate: rate, taxable_amount: 0, cgst_amount: 0, sgst_amount: 0, igst_amount: 0, items: 0 };
    g.taxable_amount += Number(item.taxable_amount || 0);
    g.cgst_amount += Number(item.cgst_amount || 0);
    g.sgst_amount += Number(item.sgst_amount || 0);
    g.igst_amount += Number(item.igst_amount || 0);
    g.items += 1;
    groups.set(key, g);
  });
  return [...groups.values()];
}
