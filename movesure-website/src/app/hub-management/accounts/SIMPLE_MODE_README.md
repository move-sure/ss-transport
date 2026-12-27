# Accounts: Simple Mode (what changed)

**Screens changed:** Transport Khata, Truck Bhada and Labour Kharcha, under `/hub-management/accounts`.
**Why:** staff found Accounts hard to use ("like Tally"). These screens now use plain Hinglish words and simple forms. The backend and the accounting behind them are unchanged.

---

## 1. Words used on these screens

| Before | Now | Colour | Meaning |
|---|---|---|---|
| Balance Dr | **Lena hai ₹X** | green | they owe us |
| Balance Cr | **Dena hai ₹X** | red | we owe them |
| Balance 0 | **Hisab barabar** | grey | all settled |
| Collect Payment | **Paisa Aaya** | green button | money received |
| Give Payment / Pay | **Paisa Diya** | red button | money paid |
| New Bill (PF) | **Transport se lena** | | PF bill: the transport owes us |
| Payable Bill | **Transport ko dena** | | their bill: we owe the transport |
| Add Trip Bhada | **Bhada jodo** | | add a trip's bhada |
| Add Expense (labour) | **Kaam jodo** | | add labour work |
| History | **Khata** | | passbook of entries |

The English meaning is shown in small text under each label.
**Advanced screens are unchanged:** Ledger Master, Day Book, the voucher page and Audit Log still show Dr/Cr.

---

## 2. Screen layout (all three screens)

```
┌──────────────────────────────────────────────────────────────────────┐
│ [icon] Truck Bhada        [KUL LENA HAI ₹..] [KUL DENA HAI ₹..] [+ Naya] │
├────────────────────────┬─────────────────────────────────────────────┤
│ Search name / phone    │ SARWAISH · 98xxxx          Dena hai ₹150    │
│ [Sab][Lena][Dena][Barabar]│ [Bhada jodo] [Paisa Diya] [WhatsApp] [⟳] │
│────────────────────────│─────────────────────────────────────────────│
│ S  SARWAISH   ₹150     │ [Khata] [Bills (1 baaki)]  Sab|Aaj|Is mahine|Dates │
│               DENA HAI │ Date | Entry | Detail | Amount | Balance | Edit │
│ ...                    │ 26/12 | Bhada | Lucknow trip | ₹150 | ₹150 D | ✎ │
└────────────────────────┴─────────────────────────────────────────────┘
```

- **Top bar:**
  - **Kul lena hai** and **Kul dena hai**: totals across the list, with how many parties are on each side.
  - **+ Naya Driver / Labour / Transport**.
- **Left list:**
  - Rows are large and have a green, red or grey edge.
  - The biggest balance is listed first.
  - Search works on name or phone.
  - Filter chips: **Sab / Lena hai / Dena hai / Barabar**.
- **Right side (the khata):**
  - **Header:** the name, a phone number you can tap to call, the GSTIN, and the balance in big green or red text.
  - **Buttons:** the screen's own actions, plus **WhatsApp** and **Refresh**.
  - **Khata tab:** newest entries first. Each entry has a tag (Paisa Aaya, Paisa Diya, Bhada, Kaam, PF bill, Kaat bill). Each balance is marked **L** (lena) or **D** (dena), and every row has an **Edit** button.
  - **Date filter:** Sab / Aaj / Is mahine / custom dates.
  - **Bills tab:** open and settled bills. Void bills are hidden.
- **WhatsApp:** sends the party their current balance and last 5 entries. If the party has a phone number, the chat opens straight to them.
- **Phone screens:** the list and the khata show one at a time, with a "Wapas list" back button, and khata rows become cards.
- **Empty lists** tell you what to do next, for example "Koi entry nahi" or a "+ Naya" button.

---

## 3. Buttons on each screen

| Screen | Path | Buttons |
|---|---|---|
| **Transport Khata** (was "Transport PF Collection") | `/accounts/transporters` | **Paisa Aaya**, **Paisa Diya**, **Transport se lena** (PF bill), **Transport ko dena** (their bill) |
| **Truck Bhada** | `/accounts/drivers` | **Bhada jodo**, **Paisa Diya** |
| **Labour Kharcha** | `/accounts/labour` | **Kaam jodo**, **Paisa Diya**, **Print** |

---

## 4. The Paisa Aaya / Paisa Diya form (`MoneyModal.js`)

One form replaces the old Collect / Give / Pay forms on these screens.

```
┌─ PAISA AAYA ──────────────────────────┐
│ Kisse aaya?  NEW INDIA EXPRESS        │
│              Dena hai ₹1,05,000       │
│ Kitna?  ₹ [ 5,000 ]                   │
│         (Pura hisab ₹..) (AUG BILL ₹..)│
│ Kaise?  ( Cash ) ( Bank / Cheque )    │
│ Date [today]   Note [optional]        │
│ ✓ Bill AUG-2026: ₹5,000 (₹2,000 baaki)  badlo │
│ [        SAVE ₹5,000        ]         │
└───────────────────────────────────────┘
```

- **What it asks:** only amount, cash or bank, date (today by default) and an optional note.
- **Quick amount buttons:**
  - "Pura hisab": the full balance, shown only when the balance is on that side.
  - The oldest open bill's amount.
- **Bill settling is automatic:**
  1. The form looks at the open bills going the right way: **receivable** bills for Paisa Aaya, **payable** bills for Paisa Diya. Void bills are skipped.
  2. It picks the **oldest** one.
  3. If the amount is no more than that bill's balance, the payment is sent against that bill. The preview shows how much will be left (`baaki rahega`).
  4. If the amount is **more** than the bill, the whole amount is saved as **Advance**, because the backend can't split one payment across bills yet. The bill stays open, and the preview warns about this.
  5. The small **badlo** link lets an accountant choose a different bill, or "Kisi bill ka nahi" (advance).
- **Other behaviour:**
  - Save is locked while saving, so a double tap can't create two entries.
  - On a phone, the form slides up from the bottom.
  - Common error messages are shown in plain words (`friendlyError`).

**What it sends:**
```json
{ "amount": 5000, "payment_mode": "cash", "bank_ledger_id": "(bank only, optional)",
  "bill_reference_id": "(auto-picked bill, optional)", "date": "2026-12-27",
  "narration": "(only if a note is typed)", "branch_id": "...", "created_by": "..." }
```

---

## 5. The Bhada jodo form (`BhadaModal.js`)

- Type the **Challan No**, and the form looks the challan up in Supabase `challan_details` after a short pause:
  - It fills in the **Truck No** from `trucks.truck_number`.
  - It shows "Challan mila · Driver: X · date".
  - If the challan isn't found, it shows a warning, but you can still save.
- Then you enter the **amount**, **date** and an optional **note**.
- A line shows "Save karne par X ka Dena hai ₹... badh jayega" before you save.
- **What it sends:** `{ challan_no, truck_number?, amount, date, narration?, branch_id, created_by }`.

---

## 6. Backend APIs used (nothing new)

| Action | Endpoint |
|---|---|
| Lists | `GET /api/ledger/transporters`, `/drivers`, `/labour` with `?branch_id=` |
| Khata (party detail) | `GET /api/ledger/transporters/{id}`, `/drivers/{id}`, `/labour/{id}`. Returns `ledger`, `balance`, `bills` and `statement` |
| Paisa Aaya (transport) | `POST /api/ledger/transporters/{id}/collect` |
| Paisa Diya | `POST /transporters/{id}/give`, `POST /drivers/{id}/pay`, `POST /labour/{id}/pay` |
| Transport se lena / ko dena | `POST /transporters/{id}/pf-bill`, `POST /transporters/{id}/payable-bill` |
| Bhada jodo | `POST /drivers/{id}/bhada` |
| Kaam jodo | `POST /labour/{id}/expense` |
| Edit / Delete an entry | `PUT /vouchers/{id}`, `POST /vouchers/{id}/cancel` (existing `EditVoucherModal`) |
| Add a party | `POST /transporters`, `/drivers`, `/labour` |
| Bank list | `GET /api/ledger/banks` |
| Challan lookup | Supabase `challan_details` (+ `trucks`, `staff`), read only |

**What the form logic relies on in the API responses:**
- Bills have `direction` (`receivable` / `payable`) and `is_void`.
- Statement rows have `voucher_type`, `bill_allocation_type`, `running_balance` and `running_balance_type`.

---

## 7. Files

| File | Change |
|---|---|
| `components/hub-management/accounts/PartyMasterDetail.js` | **Rewritten:** totals bar, big list and filters, khata tabs, date filter, WhatsApp, phone-friendly layout |
| `components/hub-management/accounts/MoneyModal.js` | **New:** Paisa Aaya / Paisa Diya form with automatic bill settling |
| `components/hub-management/accounts/BhadaModal.js` | **New:** Bhada jodo form with challan lookup |
| `components/hub-management/accounts/helpers.js` | **Added:** `inr()`, `balanceText()`, `TONE_TEXT` / `TONE_BG`, `friendlyError()`, `openBillsFor()` |
| `app/hub-management/accounts/transporters/page.js` | **Rewritten:** Transport Khata buttons and forms |
| `app/hub-management/accounts/drivers/page.js` | **Rewritten:** Bhada jodo + Paisa Diya |
| `app/hub-management/accounts/labour/page.js` | **Rewritten:** Kaam jodo + Paisa Diya + Print |
| `components/hub-management/accounts/AddLabourExpenseModal.js` | Title changed to "Kaam jodo" |
| `components/hub-management/accounts/SideNavbar.js`, `app/hub-management/accounts/page.js` | Menu and home card labels changed ("Transport Khata", etc.) |

- **Removed from these screens:** the transporter summary strip (replaced by the totals bar), the bill dropdown in payments, and the Dr/Cr columns in history.
- **Still used elsewhere:** `PayModal.js` is not deleted.

---

## 8. Not done yet (from the Simple Mode spec)

| Item | Needs |
|---|---|
| Home "Aaj ka hisab": today's totals, galla, To-Do list | frontend only |
| Hide Advanced screens by role; lock staff to their own branch | frontend only |
| Galla close (counted cash vs expected) | backend `POST /cash-manager/close` (local storage until then) |
| One search across all party types | frontend (4 cached lists) or backend `GET /parties/search` |
| One merged transport balance (PF + bilty ledger) | backend `GET /transport-khata` |
| Split one payment across several bills | backend `auto_settle: true` |
| Undo for 10 seconds after save | frontend only |
| Edit opens the original form pre-filled (per-screen `PUT` endpoints) | frontend only |

---

## 9. How to check

1. **Truck Bhada:**
   - Pick a driver → **Bhada jodo**.
   - Type a real challan no and check that the truck number fills in.
   - Save, and the balance should show **Dena hai**.
2. **Paisa Diya:**
   - Enter less than the oldest bill: the preview should show the bill with a "baaki" amount.
   - Enter more: the preview should say Advance.
3. **Transport Khata:**
   - **Transport se lena** → the balance goes up on the **Lena hai** side.
   - **Paisa Aaya** → the oldest receivable bill is settled.
4. **Edit** on a khata row → change the amount → the balance updates.
5. **WhatsApp** opens a chat with the balance text.
6. On a phone-width screen, the list and khata switch with the back button.
