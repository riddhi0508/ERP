# Changing the design of Quotation / Proforma Invoice / Purchase Order

The three printed documents come from three **Word files in this folder**. Open one in Word, change it, save it — the next
Word/PDF download (and the PDF attached to an e-mail) uses your change straight away. No programming, nothing to rebuild.

| Document | File to edit | Used by |
|---|---|---|
| Quotation | `quotation_template.docx` | Download Word / PDF, e-mail attachment |
| Proforma Invoice | `pi_template.docx` | Download Word / PDF, e-mail attachment |
| Purchase Order | `po_template.docx` | Download Word / PDF, e-mail attachment |

**The three files now in this folder are YOUR edited versions** (uploaded on the latest round). **Always keep a copy of the file before editing** (e.g. `quotation_template - backup.docx`). If something breaks, put the copy back.
Plain, unthemed originals of the PI and PO are in `originals/`; `php tools/make_templates.php` rebuilds the standard Rajyog design
(it OVERWRITES your edited templates — only run it if you really want to go back to standard).

## What you can change freely in Word (looks)
Fonts and sizes · colours · logo (right-click ▸ Change Picture) · letterhead text, address, phone, e-mail · table borders, widths,
heading-row colours · page margins · the stamp/signature picture · the watermark (Design ▸ Watermark) · the wording of any
fixed text (terms & conditions, documents & exclusions, notes, bank details, column titles) · adding or removing fixed rows or lines.

## The one rule: placeholders
Anything written like `${this}` is replaced by real data when the document is made. You may move a placeholder, restyle it
(font, bold, colour), or delete it — but do not rename it and do not put a space inside it. Type or paste it in one go; if Word
underlines it with spell-check, that is fine. A placeholder you invent stays as it is, printed literally.

### Quotation (`quotation_template.docx`)
| Placeholder | What is printed |
|---|---|
| `${quotation_no}` `${quotation_date}` | Quotation number, date (e.g. 02 Nov 2026) |
| `${client_name}` `${client_location}` | Client |
| `${po_no_label}` `${po_no}` `${po_date_label}` `${po_date}` | PO number and date. Label and value are both blank when the quotation has no PO, so no empty box shows. |
| `${equipment}` | e.g. “3 KL GMP Agitated Nutsche Filter Dryer (Detachable)” |
| `${grand_total}` | Total in Indian format (no ₹ — the ₹ and “/-” are typed in the template) |
| `${contact_parts}` `${diameter}` `${working_volume}` `${cake_volume}` `${filter_area}` `${dish_end}` | Specification values |
| `${shell_thk}` `${dish_thk}` `${bottom_thk}` `${manhole_bore}` `${motor}` `${gearbox}` | Specification values |
| `${spec_section}` … `${/spec_section}` | Two marker lines around the whole Technical Specification / Drive / Hydraulic part. Keep each on its own line. Everything between them is kept for ANFD quotations and removed for other products. |

All other text in the specification, offer, documents & exclusions and terms & conditions is ordinary fixed text — edit it like any Word document.
The page footer (“Quotation … Page x of y”) also uses `${quotation_no}`.

### Proforma Invoice (`pi_template.docx`)
`${pi_number}` `${pi_date}` `${po_number}` `${po_date}` `${vendor}` `${gst_no}` ·
item row (**one row, repeated for every item**): `${item_sr}` `${item_desc}` `${item_qty}` `${item_unit}` `${item_rate}` `${item_amount}` ·
`${total_basic}` `${tax_label_1}` `${tax_value_1}` `${tax_label_2}` `${tax_value_2}` `${total_with_gst}` ·
`${sum_label_1}`…`${sum_label_4}` and `${sum_value_1}`…`${sum_value_4}` (Less: Advance / Balance Due / Less: PBG / Net Payable) ·
`${payment_terms}` `${delivery_terms}` — *both are still understood by the system, but your current `pi_template.docx` no longer contains them, so the payment and delivery terms typed in the PI wizard are saved but not printed. Put the two placeholders back (for example in the NOTE box) if you want them on the PI.*

### Purchase Order (`po_template.docx`)
`${po_number}` `${po_date}` `${qt_ref_no}` `${qt_ref_date}` `${vendor}` ·
item row (one row, repeated): `${item_sr}` `${item_desc}` `${item_qty}` `${item_unit}` `${item_rate}` `${item_amount}` ·
`${total_basic}` `${gst_amount}` `${total_with_gst}` `${payment_terms}` `${delivery}`

## The on-screen PI and PO
When a PI or PO is opened in the ERP (and in the PI "Preview" before saving) it is drawn by `web/src/features/documents/` (`PiDocument.tsx`, `PoDocument.tsx`, `DocumentSheet.tsx`) so that it looks like the PDF. It is a look-alike, not the Word file itself: if you restyle the Word template, those files are where the screen is brought back in line (ask a developer). The "PDF" button always gives the real thing.

## Cautions
* **PI and PO item table:** keep the row that holds `${item_sr}`…`${item_amount}` as a single table row. The system repeats it per
  item and shrinks row heights automatically so the document stays on one page — do not merge cells in that row or split it in two.
* Do not turn the document into several sections or add a different first-page header: the watermark lives in the page header.
* Fonts must exist on the computer that opens the Word file (Revue and Cambria come with Microsoft Office).
* Save as **.docx** (not .doc, not “Strict Open XML”), and upload it to this folder with the same file name.
* The **on-screen Quotation Preview** in the ERP is a separate screen (`web/src/features/quotation/PdfPreviewPage.tsx`). Changing the
  Word template does not change that screen; ask a developer if you want the two kept identical.

## If a download shows a design that is not yours
The quotation falls back to the built-in standard design when `quotation_template.docx` is missing or damaged (the reason is
written to the PHP error log). Put your file back in this folder to use it again.
