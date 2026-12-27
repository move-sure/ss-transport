# Hub Challans: linking each bilty to its delivery transport

**Where:** Accounts → **Hub** section of the side menu (`/hub-management/accounts`).
**What it does:** when a challan is **received at the hub**, each bilty on it still has to reach its destination through a **delivery transport**, for example NEW INDIA EXPRESS for Azamgarh. These screens:
- link every bilty to the right transport, and
- post it into that transport's **ledger** (khata), so we know **who owes whom, bilty by bilty**.

---

## 1. The idea in one picture

```
Booking branch                     Hub (Kanpur)                          Delivery transport
──────────────                     ────────────                          ──────────────────
Bilty A15702 ─┐
Bilty A15703 ─┼─► Challan 0437 ──► "Received at hub" ──► assign each ──► NEW INDIA EXPRESS ledger
Bilty 8090  ──┘    (truck)          (challan screen)      bilty           ├ GR 8090  to-pay  Dr 4,102
                                                                          └ GR A15702 paid   Cr   608
```

**Every bilty becomes one entry in one transport ledger.** The amount depends on who collects the freight:

| Bilty payment | Who collects the money | Entry in the transport's ledger | Meaning |
|---|---|---|---|
| **To-pay** | The delivery transport collects the full freight from the consignee | **Dr pf**, where pf = total − kaat − dd | The transport **owes us** the freight minus their kaat |
| **Paid** | We already collected the freight at booking | **Cr kaat** | **We owe** the transport its kaat (delivery charge) |

- **Kaat** is the transport's delivery charge for that bilty: rate × weight, or rate × packages.
- **DD** is the door-delivery charge, if any.
- **pf** is what's left for us on a to-pay bilty.

Example from challan 0437:
- GR 8090, to-pay ₹4,710, AZAMGARH, 320 kg.
- Kaat is ₹1.90/kg × 320 = **₹608**, so pf = 4,710 − 608 − 0 = **₹4,102 Dr**.
- NEW INDIA EXPRESS owes us ₹4,102 for this bilty.

---

## 2. The screens

| Screen | Path | Use it for |
|---|---|---|
| **Hub Challans** | `/accounts/transport-challans` | All challans received at the hub, with an assigned/total progress bar |
| **Challan page** | `/accounts/transport-challans/[challan_no]` | Every bilty of one challan: suggested transport, kaat, pf, status. Assign here. |
| **Unassigned Bilties** | `/accounts/transport-unassigned` | Every received bilty (from any challan, in a date range) that is in no transport ledger yet |
| **Transport Ledgers** | `/accounts/transport-ledgers` | Each transport's net balance and its to-pay / kaat / pf totals |
| **Transport ledger page** | `/accounts/transport-ledgers/[id]` | Collect / Give money, Refresh kaat, and the Bilties / Statement / Settings tabs |

### 2.1 Hub Challans (list)
- **Filters:** From / To dates (default: last 30 days), and **"Only with unassigned bilties"**.
- **Columns:** Challan, Date, From branch, Received at hub (date and time), Bilties, and an **Assigned to transports** progress bar (green when all are done, amber otherwise).
- **Header counters:** challans · bilties · assigned · left.
- Clicking a row opens the challan.

### 2.2 Challan page: the assign table
**Header:** challan no, date and received time, plus cards for **Bilties**, **Assigned (%)**, **To-pay total** and **Paid total**. An **Auto-assign challan** button sits at the top.

The **table** (`BiltyAssignTable.js`) has one row per bilty, sorted like the printed challan: destination city code A→Z, then GR no.

| Column | What it shows |
|---|---|
| ☐ | Tick to include the bilty in **Assign selected** |
| GR | GR no. **M** = manual bilty. A blue badge such as **Pohonch 2590** / **Crossing …** / **Bilty no …** is **proof** the transport received it (information only; see 3.4). |
| Date, Station, Consignor, Consignee | From the bilty |
| To-pay / Paid / Wt | Amounts and weight |
| Kaat | Estimated kaat (amber when 0). Hover to see the rate, source and DD. |
| pf | Signed amount: **green Dr** (transport owes us) or **red Cr** (we owe kaat) |
| Transport | The **suggested** transport, with a tag for where the suggestion came from (3.1). Click it to choose another (3.2). |
| Status | **Ready**, **Ready (chosen)**, **No kaat** (with a 🧮 Add kaat button), **No transport found: pick one**, **Blocked: reason**, or **In ⟨ledger⟩** (already assigned) |

**Filter tabs** (each shows its count): **To assign** (default: ready + no kaat + no transport), All, No transport, No kaat, Assigned, Blocked, **With pohonch / bilty no**.
**Search** matches GR, station, party or transport name.

**Sticky bottom bar:**
- **N selected**, **Dr (they owe)**, **Cr (we owe kaat)** and **Net**.
- **Add kaat rate** and **Assign selected**.

**After Assign**, a result box lists:
- ✓ **N assigned**, and which ledgers they went to.
- **Skipped** bilties with the reason. When the reason is a missing kaat, a one-click **"Add kaat rate for N"** button appears.
- **"Posted to a different transport than the kaat record"**: information only, for when you chose a transport other than the one in the kaat table.

### 2.3 Unassigned Bilties
- The same table, with a **Challan** column, across every received challan in a date range.
- **Filters:** no transport found, no kaat, blocked, with proof.
- Use it to clear the backlog without opening challans one by one.

### 2.4 Transport ledger page
- **Collect:** the transport pays us (settles **receivable** bilty bills).
- **Give:** we pay the transport its kaat (settles **payable** kaat bills).
- **Refresh kaat:** preview, then apply. It updates totals, kaat and narrations, unassigns bilties whose station changed, and lists bilties to review. Bilties flagged for review get a red **REVIEW** badge.
- **Tabs:**
  - **Bilties:** kaat / dd / pf, outstanding, and **unassign**.
  - **Statement:** Dr/Cr with running balance, plus CSV / PDF export.
  - **Settings:** which transport rows belong to this ledger, **allow zero kaat**, and **Merge** into another ledger.

---

## 3. How the linking works

### 3.1 Which transport is suggested
The backend picks a transport for every bilty and says where the suggestion came from (`suggested.source`). The UI shows it as a tag:

| `source` | Tag | Meaning |
|---|---|---|
| `kaat_table` | **kaat** | A kaat record already exists for this GR (the strongest signal) |
| `bilty` | **bilty** | The transport is written on the bilty itself |
| `bilty_gst` | **gst** | Matched by the transport GSTIN on the bilty |
| `station_rate` | **rate** | A station kaat rate exists for one transport at this destination |
| `station_rate_prior` | **rate·priority** | Several have rates; the priority transport for that station wins |
| `city_prior` | **priority** | The default (priority) transport for that city, with no rate |
| *(you chose)* | **chosen** | Picked by hand in the table |

If nothing matches, the row shows **"No transport found: pick one"**.

### 3.2 Choosing a transport by hand (`TransportPicker.js`)
- There is **one row per transport company**, grouped by PAN, so one company with several branches or GSTINs shows once.
- Only transports **at the bilty's station** are listed (`station_city_id`). Tags:
  - **at station**
  - **has ledger**: a transport ledger already exists
  - **no GST**
  - **"Looks like X: add to that ledger"**: a likely duplicate of an existing ledger
- Picking a transport ticks the row automatically. The kaat and pf shown are still the suggested transport's (marked `*`); **they are recalculated for your choice when you assign**.
- **Reset** (↺) goes back to the suggestion.

### 3.3 How kaat is worked out (`estimate.kaat_source`)

| Source | Label | How |
|---|---|---|
| `kaat_table` | kaat table | The kaat already recorded for this GR |
| `hub_rate` | station rate | The transport's rate for that station: per kg × weight, or per package × packages (`rate_mode`), plus DD |
| `zero` | no kaat | Nothing found: the row shows **No kaat** |

A bilty with **no kaat** is **skipped** on assign, unless the ledger has **allow zero kaat** turned on in Settings.

**Add kaat rate** (`AddKaatModal.js`) fixes this:
- **One station at a time.** A mixed selection is refused, with the list of stations.
- **Fields:** transport, **pricing mode** (per kg / per package), **rate**, optional **DD**, and two tick boxes:
  - **Save as station rate:** future bilties to that station get it automatically.
  - **Assign now:** post the bilties straight away.
- **Opens from:** the 🧮 button on a "No kaat" row, the bottom bar, or the skipped list after an assign.

### 3.4 Blocked bilties and proof
- **Blocked** (can't be ticked):
  - A **to-pay** bilty already owed in a **party ledger**, which would count the money twice.
  - A GR booked as **Kanpur Delivery income**.
- **Proof** (blue badge): a **pohonch no**, **crossing challan no** or **transport bilty no** proves the transport received the bilty. It's **not** a settlement; those bilties are assigned and posted like any other.

### 3.5 Auto-assign a whole challan (`AutoAssignModal.js`)
1. **Auto-assign challan** sends a **dry run** first. The preview groups the bilties by transport (count and pf for each) and lists what will be **left unassigned** (no transport, no kaat, blocked).
2. **Apply** posts them all in one call.
3. Whatever was left shows up in the table under **To assign**, to fix by hand.

### 3.6 What assigning actually writes
For each bilty, the backend:
1. Finds or **creates** the transport ledger for the chosen transport. Ledgers are created automatically; **+ Transport Ledger** is optional.
2. Posts **one voucher per bilty**:
   - **to-pay:** the ledger is **Dr pf**, as a **receivable** bill (reference = GR no).
   - **paid:** the ledger is **Cr kaat**, as a **payable** bill.
3. Records the link (`bilty → ledger`), so the bilty shows **"In ⟨ledger⟩"** and can't be assigned twice.

Then, on the transport ledger page:
- **Collect** settles the receivable bills; **Give** settles the payable ones.
- **Unassign** (Bilties tab) cancels that bilty's entry, and the bilty returns to the Unassigned list.

### 3.7 Keeping it in sync
- **Manual bilty edited** (station bilty form): the frontend calls `POST /transport-ledgers/bilty-changed`, so the ledger entry follows the new amount or station.
- **Rates changed later:** **Refresh kaat** on the ledger page (dry run, then apply).
- **Split ledgers** (the same company twice): **Settings → Merge** moves everything into one ledger.

---

## 4. APIs used

Base URL: `https://api.movesure.io/api/ledger/transport-ledgers`. The client is `transportLedgersApi` in `src/components/hub-management/accounts/api.js`. Every call returns `{ status, data }`; errors come back as `{ status: "error", message }`.

### 4.1 Challans and assigning

| Method + path | Used by | Body / params |
|---|---|---|
| `GET /challans` | Hub Challans list | `from_date, to_date, branch_id, page, page_size` → `data.rows[]` (`challan_no, date, branch_name, received_at_hub_timing, bilty_count, assigned_count, unassigned_count`), `data.total` |
| `GET /challans/{challan_no}` | Challan page | → `data.challan`, `data.totals` (`bilties, assigned, to_pay_total, paid_total`), `data.bilties[]` (row shape below) |
| `POST /challans/{challan_no}/auto-assign` | Auto-assign modal | `{ dry_run: true }` gives the preview (`will_assign[]`, `left_unassigned[]`); `{ dry_run: false, updated_by }` applies it |
| `POST /assign` | Assign selected | `{ items: [{ gr_no, transport_id? , ledger_id? }], updated_by }` → `assigned[]`, `skipped[{gr_no, reason}]`, `kaat_record_transport_differs[]` |
| `GET /unassigned` | Unassigned Bilties | `from_date, to_date, only_undetected` |
| `GET /transport-options` | Transport picker | `station_city_id` (always send it), `q`, `all_stations`, `grouped` → one row per company: `transport_id(s), transport_name, gstins, ledger_id, at_station, looks_like` |
| `POST /kaat` | Add kaat rate | `{ gr_nos, transport_id, pricing_mode: 'kg'\|'package', rate, dd, save_station_rate, assign, updated_by }` |
| `POST /bilty-changed` | Manual bilty form after save | `{ gr_no \| gr_nos, user_id }` |

**Bilty row** returned by `GET /challans/{no}` (real example, challan 0437):
```json
{ "gr_no": "8090", "bilty_type": "manual", "bilty_date": "2026-12-17",
  "consignor": "KOMALEY ENTERPRISES", "consignee": "LAKSHMI DEVI",
  "payment_mode": "to-pay", "packages": 8, "weight": 320.0, "total": 4710.0,
  "station": "AZAMGARH", "station_city_id": "…", "to_pay_amount": 4710.0, "paid_amount": 0.0,
  "suggested": { "transport_id": "…", "transport_name": "NEW INDIA EXPRESS TRANSPORT CO.", "gstin": "09AACPY1378F3ZC",
                 "source": "kaat_table", "ledger_id": "…", "ledger_name": "NEW INDIA EXPRESS TRANSPORT CO." },
  "estimate": { "kaat": 608.0, "dd": 0.0, "pf": 4102.0, "kaat_rate": 1.9, "kaat_source": "kaat_table", "rate_mode": "kg" },
  "assigned": null, "blocked": null,
  "proof": { "pohonch_no": "2590", "crossing_challan_no": null, "bilty_number": null } }
```
- `estimate.pf` is **signed**: positive means Dr (to-pay, they owe us); negative means Cr (paid, we owe kaat).
- `assigned` is `{ ledger_id, ledger_name, … }` once the bilty is posted.
- `blocked` is a reason (a string or `{ reason }`) when it can't be assigned.

### 4.2 Transport ledgers

| Method + path | Used by | Body / params |
|---|---|---|
| `GET /` (the base path) | Transport Ledgers list | `branch_id`, etc. → balance and to-pay / kaat / pf totals per ledger |
| `POST /` | + Transport Ledger | new ledger for one or more transport rows |
| `GET /{id}` | Ledger page | `ledger, profile, transports[], balance, summary` |
| `PUT /{id}` | Settings | `{ add_transport_ids, remove_transport_ids, allow_zero_kaat, updated_by }` |
| `GET /{id}/bilties` | Bilties tab | `challan_no, payment_mode, status, q, page, page_size` |
| `DELETE /{id}/bilties/{linkId}` | Unassign | cancels that bilty's entry |
| `POST /{id}/refresh` | Refresh kaat | `{ dry_run, updated_by }` |
| `POST /{id}/merge` | Settings → Merge | `{ into_ledger_id, updated_by }` |

### 4.3 Shared ledger APIs used on the ledger page

| Method + path | For |
|---|---|
| `POST /api/ledger/transporters/{id}/collect` | **Collect**: the transport pays us (against receivable bills) |
| `POST /api/ledger/transporters/{id}/give` | **Give**: we pay kaat (against payable bills) |
| `GET /api/ledger/bills?ledger_id=` | Open bills for the Collect / Give forms |
| `GET /api/ledger/ledgers/{id}/statement` | Statement tab |
| `PUT /api/ledger/ledgers/{id}` | ✎ Edit details (name, note, phone…) |
| `GET /api/branches` | Branch bar |
| Supabase `cities` (read only) | City codes, used to sort rows like the printed challan |

---

## 5. Daily routine (for staff)

1. **Hub Challans:** tick **Only with unassigned bilties**.
2. Open the oldest challan → **Auto-assign challan** → check the preview → **Apply**.
3. Fix what's left under **To assign**:
   - **No transport:** click the Transport cell and pick one (only transports at that station are shown).
   - **No kaat:** 🧮 **Add kaat rate** (tick "save as station rate" so it doesn't happen again), with **Assign now**.
   - **Blocked:** leave it. The reason says why: party ledger, or Kanpur Delivery.
4. Repeat until every challan's bar is green. Use **Unassigned Bilties** for a final sweep of the date range.
5. When a transport pays or is paid: **Transport Ledgers** → the transport → **Collect** or **Give**.

---

## 6. Code map

```
src/app/hub-management/accounts/
  transport-challans/page.js                 Hub Challans list
  transport-challans/[challan_no]/page.js    one challan: assign table + auto-assign
  transport-unassigned/page.js               unassigned bilties across challans
  transport-ledgers/page.js                  transport ledgers list
  transport-ledgers/[id]/page.js             ledger: collect / give / refresh, tabs

src/components/hub-management/accounts/transport-ledgers/
  BiltyAssignTable.js        the assign table (filters, picker per row, totals, Assign selected)
  TransportPicker.js         transport chooser (one row per company, station-filtered)
  AutoAssignModal.js         dry-run preview + apply for a whole challan
  AddKaatModal.js            set kaat for no-kaat bilties (one station), save rate, assign now
  RefreshKaatModal.js        re-calculate kaat / totals on a ledger (preview → apply)
  TransportBiltiesTab.js     ledger's bilties (kaat / dd / pf, outstanding, unassign)
  TransportLedgerSettings.js transport rows, allow zero kaat, merge
  NewTransportLedgerModal.js optional manual ledger creation
  shared.js                  source tags, row status, proof badges, challan sort order, pf sign

src/components/hub-management/accounts/api.js → transportLedgersApi
```

---

## 7. Troubleshooting

| You see | Why | Fix |
|---|---|---|
| **No transport found: pick one** | No kaat record, no transport on the bilty, no station rate or priority | Pick one in the Transport cell; set a station priority / rate for next time |
| **No kaat** (amber) | No kaat record and no station rate for that transport | 🧮 Add kaat rate (tick *save as station rate*), or allow zero kaat in the ledger's Settings |
| A bilty is **skipped** after assign | Usually no kaat; the reason is listed | Use "Add kaat rate for N" in the result box |
| **Blocked** | A to-pay bilty already in a party ledger, or a GR in Kanpur Delivery | Nothing to do here; it's counted elsewhere |
| The same transport appears as two ledgers | Created under different names / GSTINs | Ledger page → Settings → **Merge** |
| The amount changed on a bilty after it was assigned | The bilty was edited | Manual bilties sync automatically (`bilty-changed`); otherwise **Refresh kaat** on the ledger |
| **REVIEW** badge on a ledger bilty | Refresh found that the station or amount changed | Check it, then unassign and assign again if it belongs to another transport |
