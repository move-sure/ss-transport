# Invoice module: how it works today, and a plan to make it easier

GST invoices (Tax Invoice, Bill of Supply, Proforma and others) issued by our companies ("tenants") to buyers ("receivers"), with PDF print.
All data comes from the backend at `https://api.movesure.io/api/invoice/*`. Nothing here reads Supabase directly.

---

## 1. Pages

| Route | File | What it is |
|---|---|---|
| `/invoice` | `app/invoice/page.js` | Invoice list: search, filters, open an invoice |
| `/invoice/create` | `app/invoice/create/page.js` | Create a new invoice **and** edit an old one (same page) |
| `/invoice/[id]` | `app/invoice/[id]/page.js` | View one invoice, then print |
| `/invoice-setup` | `app/invoice-setup/page.js` | Masters: tenants, series, receivers, inventory |

Print (shared): `components/invoice/invoice-print-modal.js` offers 4 templates:
- Classic and Modern, both from `invoice-pdf.js` / `invoice-pdf-modern.js`.
- Classic (No QR) and Modern (No QR).

The HSN summary comes from `hsn-summary.js`, with one row per HSN + GST rate.

### The setup order

```
1 Tenant (our company) → 2 Series (INV/2024-25/0001) → 3 Receivers (buyers) → 4 Inventory (items) → 5 Invoice
```

---

## 2. `/invoice`: list page (what you see)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ 📄 Invoice Management                          [⚙ Setup] [+ Create Invoice]│
├──────────────────────────────────────────────────────────────────────────┤
│ Setup Flow: (1 Tenant) → (2 Series) → (3 Receivers) → (4 Inventory) → (5) │  ← always shown
├──────────────────────────────────────────────────────────────────────────┤
│ [🔍 Search invoice, buyer, GR, pvt marks] [All Status ▾] [All Payment ▾] ⟳ │
│ Invoice No | Date | Seller | Buyer | Pvt Marks | GR | Amount | Status | Pay | 👁 │
│ ...15 rows per page...                                   ‹ 1 2 3 4 5 ›   │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Load:** `GET /api/invoice/list?page_size=50`, plus `&status=` and `&payment_status=` when those filters are set.
- **Search** runs in the browser over the loaded rows. It matches invoice no, seller, buyer, GR and pvt marks.
- **Paging** is in the browser too, at 15 rows per page.
- **👁** opens `/invoice/[id]`.
- **Status:** DRAFT, SENT, ACKNOWLEDGED or CANCELLED.
- **Payment:** UNPAID, PARTIAL, PAID or OVERDUE. Both are shown as badges only and can't be changed here.

---

## 3. `/invoice/create`: create / edit page (what you see)

```
┌ sticky bar ──────────────────────────────────────────────────────────────────────┐
│ ‹ Create Invoice   [Tenant ▾] [Series ▾ (Auto)]   (CGST+SGST|IGST|Auto) [Save] [Save & Print] │
│ ⚠ error line / ⚠ "E-Way Bill required" when total ≥ ₹50,000                       │
└──────────────────────────────────────────────────────────────────────────────────┘
┌ All Invoices (open by default) — click any to edit ───────────── ⟳ ▴ ┐
│ [🔍 search]  ✎ INV/24-25/0012  BUYER NAME  LOT-A  01/12/2026  ₹12,400  DRAFT │  ← up to 500 rows
└──────────────────────────────────────────────────────────────────────┘
┌ Seller Details ─────┐ ┌ Buyer Details ───────┐ ┌ Invoice Settings ────┐
│ Company Name *      │ │ Select Receiver ▾    │ │ Invoice Type ▾       │
│ GSTIN               │ │ Buyer Name *         │ │ Supply Type ▾        │
│ PAN                 │ │ GSTIN                │ │ Place of Supply      │
│ State Code          │ │ Aadhaar No           │ │ Pvt Marks / Lot No.  │
│ Address             │ │ State Code           │ │ Invoice Date         │
│                     │ │ Billing Address      │ │ Due Date             │
│                     │ │                      │ │ Status ▾  ☐ Reverse  │
└─────────────────────┘ └──────────────────────┘ └──────────────────────┘
┌ Transport & Reference ──────────────────────────────────────────────────┐
│ Transport Name | GR Number | Challan No | PO Number | PO Date | E-Way Bill │
└─────────────────────────────────────────────────────────────────────────┘
┌ Line Items ─────────────────────────────────────────────────────────────┐
│ QUICK ADD [Cable Locks ▾] [200 pcs/box ▾] [Boxes] = 400 PCS · HSN · GST [+ Add Line] │
│ # | Search/Item | HSN | Qty | Unit | Rate | Disc% | GST% | Weight | Amount | 🗑 │
│ + Add Line Item                                                          │
└─────────────────────────────────────────────────────────────────────────┘
┌ Notes & Terms ─────────┐ ┌ Invoice Summary ──────────────────┐
│ Notes                  │ │ Subtotal / Discount / Taxable      │
│ Terms & Conditions     │ │ CGST + SGST  or  IGST / Round off  │
│                        │ │ [ Total Amount  ₹ 12,400 ]         │
└────────────────────────┘ └────────────────────────────────────┘
                     [Cancel] [New Invoice] [Save Only] [Save & Print]
```

### What happens behind it

1. **On open**, 4 calls run together:
   - `GET /api/invoice/tenants`
   - `GET /api/invoice/series`
   - `GET /api/invoice/receivers`
   - `GET /api/invoice/inventory`

   The **last tenant** is auto-selected, along with its default series. The tenant also fills the Seller card and the terms, and sets the due date from its payment terms.
2. **All Invoices panel** calls `GET /api/invoice/list?page_size=500`. Clicking a row calls `GET /api/invoice/{id}` and fills the whole form, which switches the page to **Edit mode**: the title becomes "Editing Invoice …" and the buttons become Update.
3. **Select Receiver** fills the buyer name, GSTIN, Aadhaar, state code and billing address.
4. **Item search** is a dropdown over the inventory. Picking an item fills HSN, unit, rate, GST, cess and discount. You can also type any name by hand.
5. **Quick Add** works from fixed presets in the code (`QUICK_ITEMS`):
   - Cycle frame locks: 160 pcs a box.
   - Cable locks and handle locks: 150, 200, 240 or 300 pcs a box.

   Boxes × box size gives the quantity, and the line is added.
6. **Tax type** is chosen automatically: same seller and buyer state code gives CGST+SGST, different gives IGST. The toggle in the top bar can force either one.
7. **Totals** are worked out per line:
   - gross = qty × rate
   - taxable = gross − discount
   - GST is split by tax type
   - the grand total is rounded to the rupee
8. **Save:**
   - New invoice: `POST /api/invoice/create` with the series id.
   - Edit: `PUT /api/invoice/{id}/edit`.

   After saving it goes to `/invoice`.
9. **Save & Print** saves the same way, then opens the print modal. Closing the modal goes to `/invoice`.

### Things to know or fix (found while reading the code)

| # | Issue | Where |
|---|---|---|
| 1 | **A 0% GST line is saved as 18%**: `parseFloat(l.gst_rate) \|\| 18` treats 0 as empty. Quantity 0 becomes 1 the same way | `buildBody()` |
| 2 | **The CGST/IGST toggle only affects the print.** The backend works out its own split from the state codes, so the saved invoice and the printed one can differ when the toggle is forced | `buildPdfResult()` comment |
| 3 | The list page loads only the latest **50** invoices; older ones can't be found by search | `/invoice` `page_size: 50` |
| 4 | The create page loads up to **500** invoices on every visit, and the panel is open by default above the form, pushing the form down | `loadRecent()` |
| 5 | The line's own pvt marks are always replaced by the invoice's pvt marks when those are filled | `buildBody()` |
| 6 | The tax toggle is hidden on phones (`hidden sm:flex`) | top bar |
| 7 | No way to cancel or mark paid from the list; status and payment are only badges | `/invoice` |
| 8 | The seller is fully editable on every invoice, though it always comes from the tenant | Seller card |

---

## 4. Plan: an easier UI (proposal; nothing changed yet)

The aim is to make a normal invoice (one buyer, a few items) take **one screen and about 30 seconds**.

### 4.1 Create page: new layout

```
┌ sticky bar ──────────────────────────────────────────────────────────────┐
│ ‹ New Invoice · SS TRANSPORT CORP ▾ · INV/25-26/0042 (auto)   [Save] [Save & Print ▸] │
└──────────────────────────────────────────────────────────────────────────┘
┌ LEFT (main) ─────────────────────────────────────────┐ ┌ RIGHT (sticky) ─────┐
│ 1  BUYER                                              │ │ SUMMARY             │
│   [🔍 Type buyer name or GSTIN…  ▾]  [+ New buyer]    │ │ Items        3      │
│   ABC INDUSTRIES · 09XYZ… · Lucknow (UP)  ✎ change    │ │ Taxable  ₹10,500    │
│                                                       │ │ CGST       ₹945     │
│ 2  ITEMS                                              │ │ SGST       ₹945     │
│   Quick: [Cable Locks] [Handle Locks] [Frame Locks]   │ │ Round off  −0.00    │
│   ┌ Item ────────── Boxes  Pcs   Rate   GST   Amount ┐ │ │ ─────────────────   │
│   │ CABLE LOCKS     2×200  400   30.00  18%  14,160  │ │ │ TOTAL  ₹12,390      │
│   │ [🔍 add item…]                                   │ │ │                     │
│   └───────────────────────────────────────────────────┘ │ │ Tax: CGST+SGST auto │
│                                                       │ │ ⚠ E-Way Bill needed │
│ 3  DETAILS   Date [12/12/2026]  Pvt Marks [LOT-A]     │ │   (≥ ₹50,000)       │
│             GR No [A00123] → fills transport/challan  │ └─────────────────────┘
│   ▸ More (type, supply, PO, due date, reverse charge, │
│           e-way bill, notes, terms)                   │
└───────────────────────────────────────────────────────┘
```

### 4.2 Changes, in priority order

1. **Fix issues 1 and 2 first** (0% GST and the tax toggle). They change money.
2. **Seller becomes a one-line chip.** It comes from the tenant, with "change" opening the tenant dropdown, so there is no 5-field card.
3. **One buyer search box** for name or GSTIN, with a **"+ New buyer"** popup that saves to receivers. It replaces the receiver dropdown plus 6 fields. Once picked, the buyer shows as a single line with "✎ change".
4. **Items table first.** Add quick-item chips (one click, then type the boxes), a box count × box size column, and a hidden Disc% and Weight unless used. Enter adds the next row.
5. **Summary on the right, sticky**, always visible while adding items, together with the tax type and the e-way bill warning.
6. **"More" folds away rarely used fields:** invoice type, supply type, place of supply, due date, status, reverse charge, PO, e-way bill, notes and terms. Defaults stay as they are today.
7. **GR No lookup (optional).** Typing a GR fills the transport, challan and e-way bill from the bilty.
8. **Move "All Invoices" out of the create page.** Edit opens from the list page (`/invoice` → ✎ Edit → `/invoice/create?id=…`), so the create page loads fast.
9. **Save & Print** opens the print modal and stays on the page, with "New invoice" and "Back to list" buttons, so the next invoice can be started at once.

### 4.3 List page

- Server-side search and paging, so all invoices can be found (`/api/invoice/list?search=&page=`), if the backend supports it.
- Row actions: **✎ Edit**, **🖨 Print** (opens the print modal straight away), **Mark paid**, and **Cancel**.
- Hide the "Setup Flow" strip once tenants and series exist, showing it only for first-time setup.
- Small totals strip above the table: this month's total, unpaid and overdue amounts.

### 4.4 Backend checks needed before building

- Does `/api/invoice/list` accept `search`, `page`, `from` and `to`? (For 4.3.)
- Can create and edit accept a **tax type** (or per-line CGST, SGST and IGST), so the forced toggle is saved? (For issue 2.)
- Is there an endpoint to change status and payment (cancel, mark paid)?

---

## 5. Bills ↔ bilties (built, December 2026)

Frontend for the backend "Bills ↔ Bilties, challan by challan" API. It needs `migrations/028_invoice_bilty_links.sql` and the new routes on the server. Until those are live, each screen shows "not live on the server yet" instead of breaking.

| Where | What | API |
|---|---|---|
| `/invoice` → **Invoices** tab | Server search and paging (when the list returns `total`; otherwise the old load-500 fallback), GR / challan column, ADVANCE badge, Advance-only filter, ✎ Edit per row | `/list?search=&page=&is_advance=` |
| `/invoice` → **Challans** tab | Challans by date range: bilties, manual, billed, party only, red **no bill** count, bills, amount. Includes a quick "Open challan no" box | `/challans` |
| `/invoice/challan/[no]` | Summary, firm totals, filters (No bill / Billed / Party only / Manual), every bilty with its bill chips, 💡 suggested bills with **Link**, and **+ Create bill** (opens create with the bilty prefilled) | `/challan/{no}`, `/{id}/link-bilty` |
| `/invoice` → **Pending bills** tab | Bills with no bilty (advance and older ones), suggested bilties with score and **Link**, plus **Find GR…** | `/pending-bills`, `/bilty-search`, `/suggest-bilties` |
| `/invoice/create` → **Bilty** block | For a bilty / Advance bill. Pick list of unbilled bilties (by challan or search, Enter = exact GR), "Looks like…" suggestions from pvt marks, and a confirm before adding a second bill on a billed bilty. Edit mode shows linked bilties with ✕ unlink. `?id=` opens edit, and challan rows prefill with `?station_bilty_id=…&pvt_marks=…&packages=…` (marks become `RAJAN/3`) | `/unbilled-bilties`, `/bilty-search`, `/suggest-bilties`, `link_bilty` / `force_link` / `is_advance` on create and edit |
| `/invoice/[id]` → **Bilty & history** card | Linked bilties (unlink with a reason), Link bilty dialog, timeline | `/{id}/history`, `/{id}/link-bilty` |

**409 handling.** When the bilty already has bills, the user is asked first. On create or edit nothing has been saved yet, and the request is resent with `force_link: true`. When linking, it is resent with `force: true`.

**Also fixed:** a line with 0% GST is now saved as 0%. Before, it was saved as 18% (issue 1 above).

**Code:**
- `components/invoice/bilty-link-api.js`: API helpers.
- `bill-badges.js`: badges and chips.
- `link-bilty-modal.js`: the link dialog and `linkWithConfirm`.
- `challans-tab.js`, `pending-bills-tab.js`, `bilty-picker.js` and `invoice-history.js`: the screens above.

---

## 6. Printing without the preview (challan page)

On `/invoice/challan/[no]`:
- **🖨 Print** and **👁 Preview** buttons appear next to every bill.
- **Print all billed (N)** prints every bill on the challan, one after another.
- Each bill prints in its **firm's template** (`print_template`; see `components/invoice/templates`).

Code: `components/invoice/print-bill.js`.
1. `loadBillForPrint(id)` loads the bill and the firm's bank details.
2. `printBillDirect(id)` renders the bill with `getTemplate(print_template)` and prints it from a hidden iframe.

**Skipping Chrome's print dialog: a one-time setup on each billing PC.**
1. Close all Chrome windows.
2. Right-click the Chrome shortcut → Properties.
3. Add ` --kiosk-printing` at the end of Target:
   `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing`
4. Start Chrome from that shortcut.

Print then goes straight to the **default printer**. Without the flag, Chrome shows its normal dialog. The ⓘ button next to "Print all billed" shows these steps in the app.
