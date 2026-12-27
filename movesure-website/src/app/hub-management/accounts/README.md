# Accounts (`/hub-management/accounts`)

The accounting module of the MoveSure website. It keeps the money side of the business:
- what transporters, drivers, labour and parties owe you, and what you owe them;
- the cash box (galla);
- Kanpur delivery income and expenses;
- the bank, cash and expense ledgers behind all of them.

You don't type debit and credit rows by hand. You click a business action ("raise a bill", "collect a payment", "add trip bhada"), and the backend creates the double-entry vouchers for you. Every screen shows amounts as **Dr / Cr**:
- **Dr:** receivable, asset or expense.
- **Cr:** payable, liability or income.

---

## 1. At a glance

| | |
|---|---|
| **Screens in the side menu** | **12** (6 daily, 3 hub, 3 advanced) |
| **Pages in total** | **18** `page.js` files: home, the 12 menu screens, and 5 detail pages |
| **Backend** | `https://api.movesure.io`. Almost everything is under `/api/ledger/*`, plus `/api/branches` |
| **API client** | [`src/components/hub-management/accounts/api.js`](../../../components/hub-management/accounts/api.js) |
| **Supabase (direct)** | Only reads the `cities` table, for city dropdowns and station names |
| **Other docs** | [FRONTEND_README.md](FRONTEND_README.md) (short screen map) and [ACCOUNTS_BACKEND_README.md](ACCOUNTS_BACKEND_README.md) (backend change requests) |

---

## 2. Layout

```
┌──────────────────────────────────────────────────────────────────┐
│  Main Navbar                                                     │
├───────────────┬──────────────────────────────────────────────────┤
│  Side menu    │  Branch bar  (one branch / All Branches)         │
│               ├──────────────────────────────────────────────────┤
│  DAILY USE    │                                                  │
│  HUB          │            The selected screen                   │
│  ADVANCED     │                                                  │
└───────────────┴──────────────────────────────────────────────────┘
```

- **`layout.js`** wraps every screen in `BranchProvider`, with the `Navbar`, `AlertSystem`, `SideNavbar` and `BranchBar`.
- **Branch bar** (`BranchBar.js` + `useBranch.js`):
  - It is one shared choice, saved in `localStorage`. Branches come from `GET /api/branches?is_active=true`.
  - Kanpur Delivery always uses the Kanpur branch.
  - Party screens (Transport PF, Truck Bhada, Labour) and the Cash Manager fall back to your own branch when "All Branches" is selected. A party or a cash box always belongs to one branch.
- **Home (`/accounts`)** shows cards for every screen, plus the Transport PF headline: total receivable and total payable, from `transporters/summary`.

---

## 3. All options (screens)

### 3.1 Daily use (6)

| # | Screen | Path | What it does |
|---|---|---|---|
| 1 | **Transport PF Collection** | `/transporters` | Add a transporter. Raise a **PF bill** (they owe you) or a **payable bill** (you owe them). **Collect** or **Give** money by cash or bank, either against an open bill or as an advance. |
| 2 | **Kanpur Delivery** | `/delivery` | Add **income** and **expense** per GR number. Always the Kanpur branch. |
| 3 | **Cash Manager (Galla)** | `/cash-register` | A day-by-day cash box: opening cash, everything that touched cash, closing cash. Has a **Cash Expense** button. |
| 4 | **Truck Bhada** | `/drivers` | Add a driver. **Add Trip Bhada** (challan no, truck no, amount) and **Pay**. |
| 5 | **Party Ledgers** | `/party-ledgers` and `/party-ledgers/[id]` | Bilty-wise ledgers:<br>• A **party** ledger is a consignor's paid bilties, or a consignee's to-pay bilties.<br>• A **custom** ledger holds any bilties you pick.<br>Buttons: Receive Payment, Add Bilties, Sync, Settings. |
| 6 | **Labour Kharcha** | `/labour` | Add labour. **Add Expense** (itemised per trip), **Pay**, and a printable labour ledger. |

Transport PF, Truck Bhada and Labour use one shared component, **`PartyMasterDetail.js`**:
- **Left:** a searchable party list, each with its balance.
- **Right:** the balance, action buttons, a **Bills** table and a **History** table (with Edit / Cancel per row).

### 3.2 Hub → Transport (3)

Bilties on challans **received at the hub** are posted, one by one, into the delivery transport's ledger:
- A **to-pay** bilty is **Dr pf** (total − kaat − dd). The transport owes us.
- A **paid** bilty is **Cr kaat**. We owe the transport.

| # | Screen | Path | What it does |
|---|---|---|---|
| 7 | **Hub Challans** | `/transport-challans` and `/transport-challans/[challan_no]` | Received challans, each with an assigned/total progress bar. Inside a challan:<br>• Each bilty's suggested transport, kaat, pf and status.<br>• **Assign selected**, or **Auto-assign** the whole challan (preview first).<br>• **Add kaat rate** for bilties with no kaat. |
| 8 | **Unassigned Bilties** | `/transport-unassigned` | Every received bilty that is in no transport ledger, for a date range. Filters: no transport found, no kaat, blocked, has proof. Uses the same assign table. |
| 9 | **Transport Ledgers** | `/transport-ledgers` and `/transport-ledgers/[id]` | Each transport's net balance and its to-pay, kaat and pf totals. On a ledger:<br>• **Collect** and **Give**.<br>• **Refresh kaat**.<br>• Tabs: Bilties, Statement (CSV/PDF), Settings (transport rows, allow zero kaat, merge). |

### 3.3 Advanced (3)

| # | Screen | Path | What it does |
|---|---|---|---|
| 10 | **Ledger Master** | `/ledgers` | Every ledger: banks, cash, income/expense heads, parties.<br>• Summary cards (Dr / Cr / Net) and filters (search, group, Dr/Cr/Nil, status, sort).<br>• Per row: **View / Edit / + Entry / Activate–Deactivate**.<br>• **+ New Ledger**: name, group, branch, opening balance Dr/Cr, GST and contact details. |
| | **Ledger page** | `/ledgers/[id]` | A header with all the ledger's details, plus **Edit Ledger, Add Entry (Dr/Cr), Refresh, History, Activate/Deactivate**.<br>• Balance cards.<br>• Tabs: **Statement** (date filter, running balance, Edit/Cancel per row, CSV/PDF), **Bills** (for bill-wise ledgers) and **Details**. |
| 11 | **Day Book** | `/vouchers` | Every voucher from every screen. Filter by type, date and branch, and optionally show cancelled vouchers. |
| | **Voucher page** | `/vouchers/[id]` | The voucher's Dr/Cr rows, with **Edit**, **Cancel** and **History**. |
| 12 | **Audit Log** | `/audit-log` | Who created, changed, deactivated or cancelled what, with old and new JSON. A ledger's **History** button opens this page already filtered to that ledger. |

### 3.4 Functions shared by many screens

| Function | Component | Notes |
|---|---|---|
| Cash or bank | `PaymentModeField.js` | Pick Cash or a bank (`banks` API). Leave the bank blank to use the default bank. |
| Pay against a bill | `PayModal.js` | Pick an open bill and the amount fills in. Edit it for a part payment. |
| Raise a bill / bhada / expense | `AddChargeModal.js`, `AddLabourExpenseModal.js` | An amount plus that screen's reference fields. |
| Edit / Cancel a transaction | `EditVoucherModal.js` | **Correct** edits in place: the voucher no stays the same and bills are recalculated. **Cancel** needs a reason. |
| Add a Dr/Cr entry | `LedgerEntryModal.js` | This ledger takes Dr or Cr, and the ledger you pick takes the opposite side. |
| Create / edit a ledger | `LedgerFormModal.js` | Ledger groups come from a tree. A Sundry Debtors/Creditors group turns on bill-by-bill automatically. |
| Statement | `StatementView.js` | A running-balance table with a date filter and CSV/PDF export. |
| Bills table | `BillsTable.js` | Outstanding or all bills of a bill-wise ledger. |

---

## 4. Backend APIs used

Base URL: `https://api.movesure.io`. Every call goes through `request()` in `api.js`:
- It sends a JSON body.
- It throws an `Error` with the backend's `message` or `detail` when the response is not 2xx or has `status: "error"`.

### 4.1 Core ledger: `ledgerApi`

| Area | Method + path | Used by |
|---|---|---|
| **Groups** | `GET /api/ledger/groups/tree` | Ledger Master, ledger page (group picker) |
| | `GET /api/ledger/groups` · `GET /groups/{id}` | Cash Expense modal |
| | `POST /groups` · `PUT /groups/{id}` · `POST /groups/{id}/activate` · `POST /groups/{id}/deactivate` | (in the client, not used by a screen yet) |
| **Ledgers** | `GET /api/ledger/ledgers` | Ledger Master, `LedgerPicker`, Cash Expense |
| | `GET /ledgers/{id}` · `GET /ledgers/{id}/balance` | Ledger page |
| | `POST /ledgers` · `PUT /ledgers/{id}` | New / Edit Ledger |
| | `POST /ledgers/{id}/activate` · `POST /ledgers/{id}/deactivate` | Ledger Master, ledger page |
| | `GET /ledgers/{id}/statement` | `StatementView` |
| **Bills** | `GET /api/ledger/bills` | Ledger page Bills tab, Transport ledger |
| | `GET /bills/{id}` · `POST /bills` | (in the client) |
| **Vouchers** | `GET /api/ledger/vouchers` | Day Book |
| | `GET /vouchers/{id}` | Voucher page, Edit modal |
| | `POST /vouchers` | Add Entry (Dr/Cr) |
| | `PUT /vouchers/{id}` | Edit (Correct) |
| | `POST /vouchers/{id}/cancel` | Cancel |
| **Audit** | `GET /api/ledger/audit-log` | Audit Log |

### 4.2 Daily screens

| API object | Method + path | Screen |
|---|---|---|
| `transportersApi` | `GET /api/ledger/transporters?branch_id=` | Transport PF list |
| | `GET /transporters/summary` (live balances, optional bill month or date range) | Home, Transport PF |
| | `POST /transporters` · `GET /transporters/{id}` | Add / open a transporter |
| | `POST /transporters/{id}/pf-bill` | New PF bill (they owe you) |
| | `POST /transporters/{id}/payable-bill` | Payable bill (you owe them) |
| | `POST /transporters/{id}/collect` · `POST /transporters/{id}/give` | Collect / Give (also used by the Transport ledger page) |
| `deliveryApi` | `GET /api/ledger/delivery` (merged) · `GET /delivery/income` · `GET /delivery/expense` | Kanpur Delivery |
| | `POST /delivery/income` · `POST /delivery/expense` | Delivery modals |
| `cashManagerApi` | `GET /api/ledger/cash-manager` | Cash Manager |
| | `POST /cash-manager/expense` | Cash Expense |
| `driversApi` | `GET /api/ledger/drivers` · `POST /drivers` · `GET /drivers/{id}` | Truck Bhada |
| | `POST /drivers/{id}/bhada` · `POST /drivers/{id}/pay` | Add Trip Bhada / Pay |
| `labourApi` | `GET /api/ledger/labour` · `POST /labour` · `GET /labour/{id}` | Labour Kharcha |
| | `POST /labour/{id}/expense` · `POST /labour/{id}/pay` | Add Expense / Pay |
| `banksApi` | `GET /api/ledger/banks` | Cash/bank picker |
| | `POST /banks/{id}/set-default` | (in the client) |
| `overviewApi` | `GET /api/ledger/overview` | (in the client, not used by a screen yet) |
| `branchesApi` | `GET /api/branches?is_active=true` | Branch bar |

### 4.3 Party Ledgers: `partyLedgersApi` (base `/api/ledger/party-ledgers`)

| Method + path | What for |
|---|---|
| `GET /party-ledgers?branch_id&kind=party\|custom` | List |
| `GET /party-ledgers/parties` · `GET /party-ledgers/name-variants` | Pick a consignor/consignee and its other spellings |
| `POST /party-ledgers` · `GET /party-ledgers/{id}` | Create / open |
| `GET /party-ledgers/{id}/bilties` · `POST /{id}/bilties` · `DELETE /{id}/bilties/{linkId}` | Bilties tab, Add Bilties, Remove |
| `GET /party-ledgers/bilty-search` | Add Bilties search |
| `POST /party-ledgers/{id}/sync` | Import / Sync bilties (dry run first) |
| `POST /party-ledgers/auto-add` | Called after a manual bilty is saved |
| `POST /party-ledgers/{id}/collect` · `PUT /{id}/collect/{voucherId}` | Receive Payment / edit a payment |
| `PUT /party-ledgers/{id}/profile` | Settings |

Add Bilties also uses `biltyGroupsApi.list` from `components/manual/station-bilty-api.js`.

### 4.4 Hub → Transport: `transportLedgersApi` (base `/api/ledger/transport-ledgers`)

| Method + path | What for |
|---|---|
| `GET /transport-ledgers/challans` · `GET /challans/{no}` | Hub Challans list and detail |
| `POST /challans/{no}/auto-assign` | Auto-assign a challan (`dry_run` to preview) |
| `POST /transport-ledgers/assign` | Assign selected bilties |
| `GET /transport-ledgers/unassigned` | Unassigned Bilties |
| `GET /transport-ledgers/transport-options` | Transport picker: one row per company (by PAN), filtered by station |
| `GET /transport-ledgers` · `POST /transport-ledgers` · `GET /{id}` · `PUT /{id}` | List, create, open, settings |
| `GET /{id}/bilties` · `DELETE /{id}/bilties/{linkId}` | Bilties tab / unassign |
| `POST /{id}/refresh` | Refresh kaat (`dry_run` to preview) |
| `POST /{id}/merge` | Merge into another ledger |
| `POST /transport-ledgers/kaat` | Add kaat rate (optionally save the station rate, and assign) |
| `POST /transport-ledgers/bilty-changed` | Re-sync after a manual bilty edit |

### 4.5 Total

The client (`api.js`) defines **84 endpoint functions**, plus `biltyGroupsApi.list` from the station-bilty client. A handful are not used by any screen yet: group create/update/activate, `bills.get/create`, `overview`, `banks.setDefault`.

---

## 5. How a transaction flows (example)

**Ramesh Transport owes ₹55,000 PF for August and pays ₹40,000 by bank.**

1. **Transport PF Collection** → select Ramesh → **New Bill** → `POST /transporters/{id}/pf-bill`. The balance shows **₹55,000 Dr**, with one open bill.
2. **Collect Payment** → pick the bill, set the amount to 40000, choose Bank → `POST /transporters/{id}/collect`.
3. The balance is now **₹15,000 Dr**, and the bill stays open with ₹15,000 left.
4. The ₹40,000 also appears on the **Bank** ledger's Statement in Ledger Master, and as a Receipt voucher in the **Day Book**.
5. If the amount was wrong → **Edit** on the History row → `PUT /vouchers/{id}`. The voucher no stays the same, the bill is recalculated, and the change is written to the **Audit Log**.

---

## 6. Code map

```
src/app/hub-management/accounts/
  layout.js                      side menu + branch bar + BranchProvider
  page.js                        home cards + Transport PF headline
  transporters/  drivers/  labour/  delivery/  cash-register/
  party-ledgers/  party-ledgers/[id]/
  transport-challans/  transport-challans/[challan_no]/  transport-unassigned/
  transport-ledgers/  transport-ledgers/[id]/
  ledgers/  ledgers/[id]/  vouchers/  vouchers/[id]/  audit-log/

src/components/hub-management/accounts/
  api.js                         every backend call
  helpers.js                     Dr/Cr labels, ₹ and date formatting
  useBranch.js  BranchBar.js  SideNavbar.js
  PartyMasterDetail.js           shared Transport PF / Truck Bhada / Labour screen
  PayModal.js  AddChargeModal.js  AddLabourExpenseModal.js  PaymentModeField.js
  CashExpenseModal.js  DeliveryModals.js  LabourLedgerPrintModal.js
  LedgerFormModal.js  LedgerEntryModal.js  LedgerPicker.js
  StatementView.js  BillsTable.js  EditVoucherModal.js
  party-ledgers/                 New party/custom ledger, Bilties tab, Settings, Receive Payment, Add Bilties, Sync
  transport-ledgers/             BiltyAssignTable, TransportPicker, AutoAssign, AddKaat, RefreshKaat, Bilties tab, Settings
```
