// The places on the papers that belong to the saved answers: red for the mistake, gold for the proof.
// The first mark of an item decides which paper opens first.
import type { Mark } from '../../shared/types.ts';

const P = 'statements/Pinnacle/', X = 'customer-files/Apex Motors/', B = 'inbox/bills/', M = 'mailbox/purchase/', C = 'contracts/';
type At = string | [on: string, near: string];
const make = (tone: Mark['tone']) => (file: string, at: At, title: string, why: string): Mark => ({ file, on: Array.isArray(at) ? at[0] : at, near: Array.isArray(at) ? at[1] : '', tone, title, why });
const bad = make('problem'), ok = make('proof');

const ADVICE = 'inbox/customer-payments/Apex payment advice 18-12-2026.jpg', STATEMENT = 'inbox/statements/Pinnacle Mouldtech statement 15-12-2026.jpg';

export const MARKS: Record<string, Mark[]> = {
  // supplier bills
  'PRP-1': [
    bad(B + 'PRP-1 Pune Resins.jpg', ['1,000', '180.00'], '20 kg too much', 'The bill asks for 1,000 kg. We accepted 980 kg, because 20 kg failed the quality check. With GST that is ₹4,248 too much.'),
    ok('goods_receipts', ['20', 'GRN-1'], '20 kg set aside', 'Stores put 20 kg in quarantine. Only 980 kg were accepted.'),
    ok('stores/GRN-1 Pune Resins signed copy.jpg', '980 20 kg', '980 accepted, 20 in quarantine', 'The signed receipt shows the same count as the ERP.'),
    ok('quality/QC-027 Pune Resins ABS resin 12-12-2026.jpg', 'Surface contamination (black specks) in 20 kg', 'Why 20 kg failed', 'Quality found black specks in 4 bags. The material cannot be used and goes back.'),
  ],
  'PF-1': [
    bad(B + 'PF-1 Polyfilm.jpg', ['72.00', '5,000'], '₹4 above the order', 'Our order says ₹68 per sheet. The bill says ₹72. On 5,000 sheets that is ₹23,600 too much, with GST.'),
    bad(M + '2026-12-09 Polyfilm revised rates.eml', 'Rs 72 per sheet from 1 December 2026', 'Only the supplier says this', 'Purchase never replied to this email, so the new rate is not approved.'),
    ok('purchase_orders', ['68', 'PO-22'], 'The rate we ordered at', 'The order is still at ₹68 per sheet.'),
  ],
  'IWC-1': [
    ok(B + 'IWC-1 Inkwell.jpg', ['505.00', '60,600.00'], 'Higher than the order, but approved', 'The order says ₹480. Purchase approved ₹505 from 1 December, so this bill is right.'),
    ok(C + 'PR-118 Inkwell UV ink price revision 28-11-2026.jpg', '505.00 01-12-2026', 'The approved rate', '₹505 per kg from 1 December. The bill is dated 10 December.'),
    ok(C + 'PR-118 Inkwell UV ink price revision 28-11-2026.jpg', 'Approved: A. Deshpande, Purchase Head, 28-11-2026', 'Signed by Purchase', 'The Purchase Head approved it before the bill came.'),
    bad('purchase_orders', ['480', 'PO-23'], 'Old rate on our order', 'Nobody changed the order after the approval. That is why the bill stopped.'),
  ],
  'IWC-2': [
    bad(B + 'IWC-2 Inkwell.jpg', ['GSTIN 29AABCS1180F1ZQ', 'Buyer'], 'GSTIN of the wrong company', 'This is our Bengaluru company. Plant 2 in Pune ordered the ink, and its GSTIN is 27AAKCS5521D1Z4.'),
    bad(B + 'IWC-2 Inkwell.jpg', 'IGST @18% 45,000.00', 'This credit is at risk', 'With the wrong GSTIN on the bill, the GST credit of ₹45,000 may be refused.'),
    ok('purchase_orders', ['2', 'PO-24'], 'Plant 2 placed the order', 'The order and the delivery were for Pune, not for Bengaluru.'),
  ],
  'CCS-01': [
    bad(B + 'CCS-01 ChromeChem.jpg', 'a7f3c91e5b20d84f6c1e93b7a0d2f45e8c61b9d3', 'Same e-invoice number as a paid bill', 'One e-invoice number belongs to one bill only. We already paid it as CCS/1.'),
    bad(B + 'CCS-01 ChromeChem.jpg', 'CCS-01', 'Same bill number, written differently', 'CCS/1 and CCS-01 are the same bill. Only the dashes and a zero changed.'),
    bad(B + 'CCS-01 ChromeChem.jpg', 'Total (Rs) 1,06,200.00', 'Do not pay this again', '₹1,06,200 was already paid under voucher AP-15.'),
    ok('vendor_invoices', ['a7f3c91e5b20d84f6c1e93b7a0d2f45e8c61b9d3', 'CCS/1'], 'The same number on the paid bill', 'This e-invoice number is already in our books.'),
    ok('vendor_invoices', ['AP-15', 'CCS/1'], 'Already paid', 'The first copy was paid under this voucher.'),
  ],
  'MTW-1': [
    bad('vendors', ['60', 'Mahalaxmi'], '60 days is wrong', 'The agreement says 30 days, and this is a micro enterprise. With 60 days in our record, nobody would have paid by 31 December.'),
    bad('vendors', ['Not filled', 'Mahalaxmi'], 'Supplier type is missing', 'The bill shows a micro enterprise. The law gives such suppliers a shorter time.'),
    ok(B + 'MTW-1 Mahalaxmi.jpg', 'Payment terms: 30 days from acceptance of service', '30 days, not 60', 'The work was accepted on 1 December, so the bill is due by 31 December.'),
    ok(B + 'MTW-1 Mahalaxmi.jpg', 'Micro enterprise', 'A micro enterprise', 'The bill carries the Udyam number. Late payment would cost interest.'),
    ok('stores/Service acceptance Mahalaxmi tool T-114.jpg', 'Accepted on: 01-12-2026', 'Proof that the work is done', 'A service has no goods receipt. This signed paper takes its place, and the 30 days start here.'),
  ],
  'AR-3': [
    bad(B + 'AR-3 Arvind Resins.jpg', 'IGST @18% 54,000.00', 'The supplier has not reported this GST', 'The bill is not in GSTR-2B for November. Pay the bill, but hold the credit of ₹54,000 until they report it.'),
    bad('gst_2b_november', '', 'AR-3 is not on this list', 'Two other bills from Arvind Resins are here, AR-1 and AR-2. This one is missing.'),
  ],
  'PO-28': [
    bad('purchase_orders', ['54', 'PO-28'], 'Old price, never changed', 'The supplier agreed ₹51.50 from 1 October. Our order still says ₹54, so every bill at ₹54 was paid.'),
    ok(M + '2026-10-03 Kaveri Polymers revised price BZ-2201.eml', 'Rs 51.50 per unit, effective 1 October 2026', 'The new price, in the supplier’s own words', '₹2.50 less on each piece, for all supplies from 1 October.'),
    ok(M + '2026-10-03 Kaveri Polymers revised price BZ-2201.eml', 'credit note CN-0412 for Rs 30,000', '₹30,000 already came back', 'We overpaid ₹1,00,000. After this credit note ₹70,000 plus GST is still open.'),
    bad('vendor_invoices', ['54', 'PO-28'], 'Paid at the old price', '14 bills for 40,000 pieces were paid at ₹54 and not at ₹51.50.'),
  ],
  'Bill VA-4 Vikas Adhesives': [
    bad(B + 'Bill VA-4 Vikas Adhesives.jpg', ['800', '145.00'], '40 rolls too many', 'The bill asks for 800 rolls. 40 arrived damaged, so we accepted 760. With GST that is ₹6,844 too much.'),
    ok('goods_receipts', ['40', 'GRN-36'], '40 rolls set aside', 'Stores wrote: damaged in transit.'),
  ],

  // customer payments
  'RCPT-1': [
    bad(ADVICE, 'DN-AM-5102 Shortage AM-DP-1140 35,400.00', '₹23,600 of this is wrong', 'They counted 300 pieces short. 200 of them came later, on their own receipt AM-GRN-560498. Only 100 pieces, ₹11,800, are really short.'),
    bad(ADVICE, 'DN-AM-5103 Quality recovery QC-CLM-0877 11,800.00', 'Taken twice', 'Claim QC-CLM-0877 was already cut from the October payment. ₹11,800 has to come back.'),
    bad(ADVICE, 'DN-AM-5104 Retro price adj. AM-OV-3310 47,200.00', 'New price used too early', 'The lower price starts with dispatches from 1 November. These goods left on 24 October. ₹47,200 has to come back.'),
    bad(ADVICE, 'DN-AM-5105 RM price variation AM-BD-0560 70,800.00', 'No proof for this one', 'The working does not show the formula, and the annexure is missing. We ask for the papers before we accept ₹70,800.'),
    bad(ADVICE, 'DN-AM-5106 Returnable bins 36 bins 18,000.00', 'The bins were returned', 'Their Plant 2 signed for all 36 bins on 12 November. ₹18,000 has to come back.'),
    bad(ADVICE, 'DN-AM-5107 Warranty recovery 7 claims 35,000.00', 'No failure report', 'Seven claims, but no report on what failed. We ask for it before we accept ₹35,000.'),
    ok(ADVICE, 'DN-AM-5101 Line rejection AM-CE-2201 23,600.00', 'This one is fair', 'Our own engineer signed the inspection report for 100 pieces.'),
    ok(ADVICE, 'TDS Purchase of goods 0.1% 10,000.00', 'TDS, not a loss', '0.1% on ₹1 crore. We get it back as a tax credit.'),
    ok(X + 'JIR-3318 joint inspection, line rejection 5101.jpg', 'Supplier remark Defect accepted.', 'We accepted this defect', 'Our quality engineer signed it, so deduction 5101 is fair.'),
    ok(X + 'AM-GRN-560498 second receipt.jpg', '200 pcs', '200 pieces did arrive', 'This is Apex’s own receipt. It proves ₹23,600 of the shortage claim wrong.'),
    ok(X + 'AM-GRN-560498 second receipt.jpg', 'Posted on 09-12-2026 (after payment run cut-off)', 'Why they missed it', 'Their stores entered the receipt late, after the payment list was made.'),
    ok(X + 'Payment advice October.jpg', 'DN-AM-4961 Quality recovery QC-CLM-0877 11,800.00', 'Already taken in October', 'Same claim number and same amount as DN-AM-5103.'),
    ok(X + 'PA-118 price amendment.jpg', 'Dispatches from 01-11-2026', 'Start date of the new price', 'The goods on invoice 4390 left on 24 October, before this date.'),
    ok('customer_invoices', ['2026-10-24', '4390'], 'Left our plant on 24 October', 'The new price starts on 1 November, so the old price is right for these goods.'),
    bad(X + 'DN-AM-5105 raw material price.jpg', '(formula not shown)', 'The formula is missing', 'They charge ₹2.00 per piece but do not show how they got there.'),
    bad(X + 'DN-AM-5105 raw material price.jpg', 'not attached.', 'The annexure is missing', 'Without the index and the conversion factor nobody can check ₹70,800.'),
    ok(X + 'RC-2231 bin return slip.jpg', 'Received: 36 bins', 'All 36 bins came back', 'Stamped by Apex Plant 2 on 12 November. The debit note only looked at Plant 1.'),
    bad(X + 'DN-AM-5107 warranty.jpg', 'Failure analysis Not attached', 'The report is missing', 'Without it our quality engineer cannot say if the ₹35,000 is fair.'),
    ok(X + 'PA-2209 price approval.jpg', 'Rs 64.50 (raw material increase)', 'A higher price we never billed', 'Apex approved ₹64.50 instead of ₹62.00. On 57,600 pieces that is ₹1,69,920 with GST.'),
    ok(X + 'PA-2209 price approval.jpg', 'Effective 01-09-2026 (retrospective)', 'From 1 September', 'All three bills since then are still at the old price.'),
    bad('customer_invoices', ['62', 'AM-EM-1190'], 'Billed at the old price', 'Apex approved ₹64.50 from 1 September. We lost ₹2.50 on each piece.'),
  ],

  // supplier statements
  'Pinnacle Mouldtech Pvt Ltd': [
    bad(STATEMENT, 'INV-202-R ABS badge housings 1,18,000.00', 'Same bill, listed twice', 'INV-202 is one line above, with the same date and amount. There is only one e-invoice. We do not owe this ₹1,18,000.'),
    bad(STATEMENT, 'CLM-017 Additional rate recovery 11,800.00', 'Nobody agreed to this', 'The order rate of ₹20 is firm till 31 March 2027. Purchase told them not to bill any difference.'),
    bad(STATEMENT, 'OB Opening balance b/f 3,20,000.00', '₹20,000 too high', 'Our ledger starts at ₹3,00,000. They missed our payment of ₹20,000 on 28 September.'),
    bad(STATEMENT, 'Closing balance due from you 5,54,200.00', 'We owe ₹2,36,000, not this', 'Also missing on this statement: our advance of ₹50,000 on 1 November, our payment of ₹1,17,900 on 15 December, and TDS of ₹500.'),
    ok(STATEMENT, 'INV-203 Injection-moulded panels 2,36,000.00', 'This one is right. We owe it', 'The goods were accepted on 13 November. The bill is stuck on our side and must be paid by 28 December.'),
    ok(STATEMENT, 'CN-009 Credit note: rejected material 35,400.00', 'Right, but we never booked it', 'Our ledger still shows this ₹35,400 as open. The credit note went to another mailbox.'),
    bad(P + 'INV-203 tax invoice.jpg', 'PO-4410', 'Wrong order number', 'PO-4410 is a tooling order. These panels came on order PO-4401, so the ERP found no receipt and put the bill on hold.'),
    ok(P + 'INV-203 tax invoice.jpg', 'Payment terms: 45 days from acceptance of goods', 'Why 28 December is the last day', 'The goods were accepted on 13 November. 45 days later is 28 December.'),
    bad('vendor_invoices', ['On hold, no owner', 'INV-203'], 'Stuck since 14 November', 'The bill waits, but no person was told. That is why it is not in our ledger.'),
    ok(P + 'GRN-7821 signed receipt.jpg', 'PO-4401 line 2', 'The right order number', 'Stores booked the 10,000 panels on this order.'),
    ok(P + 'INV-202 tax invoice.jpg', 'Invoice no.: INV-202', 'The only bill for these goods', 'One delivery, one e-invoice. There is no separate INV-202-R.'),
    bad(P + 'CN-009 credit note.jpg', 'Emailed to purchase.plant2@sjs.example', 'Sent to the wrong mailbox', 'Accounts never saw this credit note, so ₹35,400 was never booked.'),
    ok(P + 'PAY-312 remittance advice.jpg', 'Less: rejection RN-3391 (1,500 pcs) -35,400.00', 'Already taken off this payment', 'So ₹35,400 must not be paid again. Booking CN-009 closes it.'),
    ok(P + 'Udyam certificate.jpg', 'Type of enterprise SMALL', 'A small enterprise', 'The law gives us at most 45 days to pay.'),
    ok('bank_payments_sent', ['20000', 'HDFCH26271803311'], 'Paid, but not on their statement', '₹20,000 left our bank on 28 September.'),
    ok('bank_payments_sent', ['50000', 'HDFCH26305300871'], 'Paid, but not on their statement', 'The advance of ₹50,000 left our bank on 1 November.'),
    ok('bank_payments_sent', ['117900', 'HDFCH26349918530'], 'Paid, but not on their statement', '₹1,17,900 was sent on 15 December in the evening and arrived the next morning.'),
    ok(M + '2026-12-03 Pinnacle rate request BH-118.eml', 'Please do not bill any difference until the PO is amended.', 'Purchase said no for now', 'So the ₹11,800 under CLM-017 is not owed.'),
    bad('gst_2b_november', '', 'INV-204 is not on this list', 'We paid it, but the supplier has not reported it. ₹27,000 of GST credit is at risk.'),
  ],

  // order checks
  'PO-2': [
    bad('purchase_orders', ['12.8', 'PO-2'], '₹0.60 too high', 'The supplier agreed ₹12.20 from 1 December. On 40,000 pieces that is ₹24,000 too much.'),
    ok(M + '2026-11-20 Shreeji Moulders revised quotation.eml', 'Accepted. Please supply at Rs 12.20 per piece from 01-12-2026.', 'Our buyer accepted the lower price', 'So ₹12.20 counts for every order from 1 December.'),
    bad('price_lists', ['12.8', 'TA-114'], 'The price list was never changed', 'New orders take the old price from here, so the mistake comes back each time.'),
    bad('vendor_invoices', ['12.8', 'SM-2'], 'Paid at the old price', '12,000 pieces after 1 December. ₹7,200 too much, before GST.'),
    bad('vendor_invoices', ['12.8', 'SM-3'], 'Paid at the old price', '15,000 pieces after 1 December. ₹9,000 too much, before GST.'),
    bad('vendor_invoices', ['12.8', 'SM-4'], 'Paid at the old price', '8,000 pieces after 1 December. ₹4,800 too much, before GST.'),
  ],
  'PO-3': [
    bad('purchase_orders', ['290', 'PO-3'], '₹15 per kg too high', 'By the contract the December rate is ₹230 + ₹45 = ₹275. On 8,000 kg that is ₹1,20,000 too much.'),
    bad('purchase_orders', ['290', 'PO-62'], 'Same mistake on this order', '3,000 kg at ₹290 and not at ₹275. ₹45,000 too much.'),
    ok(C + 'RC-AL-07 Vardhman Alloys rate contract.jpg', 'charge of Rs 45.00 per kg.', 'The first part of the rate', '₹45 is added to last month’s aluminium price.'),
    ok(C + 'RC-AL-07 Annexure B aluminium base price.jpg', 'November 2026 230.00 December', 'The second part of the rate', 'Orders in December use the November price of ₹230. The buyer used the month before.'),
  ],
  'PO-4': [
    bad('purchase_orders', ['10000', 'PO-4'], '4,000 kg too much', 'The latest plan needs 6,000 kg. The rest, worth ₹6,20,000, would only sit in stock.'),
    ok('material_plan', ['6000', 'PL-77790'], 'What the plan needs', 'The plan of 24 December asks for 6,000 kg.'),
    bad("planning/ABS_plan_Dec_v2 buyer's sheet.jpg", 'saved 02-12-2026', 'This sheet is three weeks old', 'The customer changed the schedule on 15 December, after this sheet was saved.'),
    bad("planning/ABS_plan_Dec_v2 buyer's sheet.jpg", 'January requirement (customer schedule) 22,000', 'Old number', 'January needs 18,000 kg after the change.'),
    bad("planning/ABS_plan_Dec_v2 buyer's sheet.jpg", 'Incoming 5,000 PO-63', 'One order is missing here', 'Another 3,000 kg is coming on order PO-64.'),
  ],
  'PO-5': [
    bad('vendors', ['60', 'Om Sai'], '60 days is too long', 'The signed agreement says 30 days. For a small enterprise the law allows 45 at most.'),
    ok(C + 'Om Sai Cartons Udyam certificate and supply agreement.jpg', 'Payment within 30 days from the date of acceptance of goods.', 'What we signed', '30 days, not the 60 in our supplier record.'),
    ok(C + 'Om Sai Cartons Udyam certificate and supply agreement.jpg', 'Type Small', 'A small enterprise', 'Late payment would cost interest.'),
  ],
  'PO-6': [
    bad('purchase_orders', ['7.8', 'PO-6'], '₹0.60 more than the group contract', 'Surya Films supplies the same film at ₹7.20. On 50,000 metres that is ₹30,000.'),
    ok(C + 'RC-PF-03 group rate contract PF-50 film.jpg', 'Rs 7.20 per metre, landed', 'The contract rate', 'It is valid for all our plants till 30 September 2027.'),
    ok(C + 'RC-PF-03 group rate contract PF-50 film.jpg', 'Surya Films PPAP-2291 Approved', 'Quality approved this supplier', 'Both suppliers are approved, so Purchase can choose.'),
  ],
  'PO-7': [
    bad('purchases_this_year', ['No', 'Bondtech'], 'The rebate is not set up', 'Nobody would claim it at the end of the year. It is about ₹2,05,000.'),
    ok('purchases_this_year', ['9750000', 'Bondtech'], '₹97,50,000 so far', 'With this order of ₹5,00,000 the year passes ₹1 crore.'),
    ok(C + 'Bondtech Adhesives addendum 2 volume rebate.jpg', 'rebate of 2% on ALL purchases of the', '2% back on the whole year', 'It counts once our purchases pass ₹1,00,00,000.'),
  ],
  'PO-8': [
    bad('purchase_orders', ['PR-5521', 'Accura'], 'Two orders for one requisition', 'PO-65 and PO-8 are both for the same mould. Each is under ₹10,00,000, together they are ₹19,00,000.'),
    bad(C + 'QT-AT-0915 Accura Toolings quotation.jpg', 'Total for the mould 19,00,000', 'Over the limit', 'The Purchase head may approve ₹10,00,000 for one need. This total needs the CFO.'),
    ok(C + 'QT-AT-0915 Accura Toolings quotation.jpg', 'Requisition PR-5521 (one requirement)', 'It is one need', 'The quotation itself says so.'),
    ok(C + 'QT-AT-0915 Accura Toolings quotation.jpg', '10,00,000 per requirement', 'The approval limit', 'It counts for the whole need, not for each order.'),
  ],
  'PO-9': [
    bad('purchase_orders', ['20000', 'PO-9'], 'These sheets are already coming', 'Release R-15 brings the same 20,000 sheets on 26 December. This order would bring them twice, for ₹2,40,000.'),
    ok(C + 'SA-IMD-22 Graphix schedule releases.jpg', 'R-15 26-12-2026 20,000 PL-77812 Confirmed', 'Already confirmed', 'Same film, same quantity, same need.'),
    ok('material_plan', ['0', 'Nothing to order'], 'The plan has no open need', 'After the delivery of 26 December nothing is missing.'),
  ],
};
