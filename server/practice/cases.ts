// Practice mode: a saved run for each case, used when there is no API key or Claude cannot be reached.
// The saved steps still run the real tools on the real files, so a changed file changes what the screen shows.
import type { FinishInput, ToolName } from '../agent/tools.ts';

export interface PracticeCase { steps: [ToolName, Record<string, unknown>][]; finish: FinishInput }

const find = (table: string, search: string, why: string): [ToolName, Record<string, unknown>] => ['find_records', { table, search, why }];
const papers = (query: string, why: string): [ToolName, Record<string, unknown>] => ['search_papers', { query, why }];
const open = (path: string, why: string): [ToolName, Record<string, unknown>] => ['open_paper', { path, why }];
const calc = (expression: string, why: string, unit?: string): [ToolName, Record<string, unknown>] => ['calculate', { expression, why, unit }];
const bill = (why: string, invoice: string, po: string, qty: number, rate: number, gst_pct: number, total: number, buyer_gstin = ''): [ToolName, Record<string, unknown>] =>
  ['match_bill', { why, invoice, po, qty, rate, gst_pct, total, buyer_gstin }];
const line = (what: string, record: string, found: string, amount: number, result: string): FinishInput['lines'][number] => ({ what, record, found, amount, result });
const act = (kind: FinishInput['actions'][number]['kind'], title: string, amount = 0, to = '', subject = '', body = '') => ({ kind, title, amount, to, subject, body });
const ev = (file: string, says: string) => ({ file, says });
const SIGN = '\n\nRegards,\nAccounts team, SJS Enterprises';
const P = 'statements/Pinnacle/', X = 'customer-files/Apex Motors/', B = 'inbox/bills/';
const PLANT2 = '27AAKCS5521D1Z4', PLANT1 = '29AABCS1180F1ZQ';

export const CASES: Record<string, PracticeCase> = {
  // ---------------------------------------------------------------- supplier bills
  'PRP-1': {
    steps: [
      open(B + 'PRP-1 Pune Resins.jpg', 'Reading the bill itself, to see what the supplier is asking for.'),
      bill('Comparing the bill with the order and the goods receipt.', 'PRP-1', 'PO-21', 1000, 180, 18, 212400, PLANT2),
      papers('Pune Resins QC-027', 'The receipt mentions 20 kg in quarantine. Looking for the quality report that explains it.'),
      open('quality/QC-027 Pune Resins ABS resin 12-12-2026.jpg', 'Reading the quality report to confirm why the 20 kg was set aside.'),
      calc('980 * 180 * 1.18', 'Working out what to pay for the 980 kg that passed.'),
      calc('20 * 180 * 1.18', 'Working out the credit note for the 20 kg that failed.'),
    ],
    finish: {
      headline: '20 kg failed quality. Pay for 980 kg.',
      finding: 'The bill is for 1,000 kg and all of it arrived, but 20 kg had black specks and was put in quarantine. This is not an entry mistake. Pay ₹2,08,152 now and ask for a credit note of ₹4,248.',
      lines: [line('Quantity', '980 kg accepted', '1,000 kg billed', 4248, '20 kg too much'), line('Rate', '₹180', '₹180', 0, 'Agrees'), line('Quality', '20 kg set aside', 'Black specks, not fit for use', 0, 'Rejected')],
      sure: 'high', sure_why: 'The receipt and the quality report say the same.',
      evidence: [ev(B + 'PRP-1 Pune Resins.jpg', '1,000 kg at ₹180, total ₹2,12,400'), ev('stores/GRN-1 Pune Resins signed copy.jpg', 'Received 1,000, accepted 980, quarantine 20'), ev('quality/QC-027 Pune Resins ABS resin 12-12-2026.jpg', 'Surface contamination (black specks) in 20 kg. Return to vendor')],
      actions: [act('pay_part', 'Pay for the 980 kg that passed', 208152), act('claim_money', 'Ask Pune Resins for a credit note for 20 kg', 4248, 'accounts@pune.example', 'Bill PRP-1: credit note needed for 20 kg', 'Dear Pune Resins team,\n\nWe accepted 980 kg against your bill PRP-1. 20 kg did not pass our quality check because of black specks (report QC-027, attached).\n\nPlease send a GST credit note for ₹4,248. Payment for 980 kg, ₹2,08,152, is moving ahead.' + SIGN)],
    },
  },
  'PF-1': {
    steps: [
      open(B + 'PF-1 Polyfilm.jpg', 'Reading the bill to see the rate they charged.'),
      bill('Comparing the bill with the order and the goods receipt.', 'PF-1', 'PO-22', 5000, 72, 18, 424800, PLANT2),
      papers('Polyfilm', 'The rate is ₹4 higher than the order. Looking for an approval of the new price.'),
      open('mailbox/purchase/2026-12-09 Polyfilm revised rates.eml', 'Reading the supplier’s email about the new rate.'),
      find('price_lists', 'Polyfilm', 'Checking if Purchase ever put a new rate in the price list.'),
      calc('5000 * 68 * 1.18', 'Working out the payment at the order rate.'),
      calc('5000 * (72 - 68) * 1.18', 'Working out the part nobody approved.'),
    ],
    finish: {
      headline: 'Price went up by ₹4, but nobody approved it.',
      finding: 'The supplier emailed a new rate of ₹72 on 9 Dec. Purchase never replied, and the order still says ₹68. Pay at the order rate now. If Purchase accepts the new rate, the balance of ₹23,600 can follow.',
      lines: [line('Rate', '₹68 on the order', '₹72 on the bill', 23600, '₹4 too high'), line('Quantity', '5,000 sheets accepted', '5,000 sheets billed', 0, 'Agrees'), line('Approval', 'No reply from Purchase', 'Supplier’s own email only', 0, 'Not approved')],
      sure: 'high', sure_why: 'No approval in the purchase mailbox, the price list or the contracts folder.',
      evidence: [ev(B + 'PF-1 Polyfilm.jpg', '5,000 sheets at ₹72'), ev('mailbox/purchase/2026-12-09 Polyfilm revised rates.eml', 'Our rate will be Rs 72 per sheet from 1 December. No reply in the thread')],
      actions: [act('pay_part', 'Pay at the order rate of ₹68', 401200), act('ask_colleague', 'Ask Purchase about the new rate', 23600, 'Purchase', 'Polyfilm rate ₹72: do you accept it?', 'Polyfilm billed 5,000 sheets at ₹72. The order says ₹68 and their email of 9 Dec has no reply. Do you accept the new rate from 1 December? The difference on this bill is ₹23,600.'), act('message', 'Tell Polyfilm why the payment is lower', 23600, 'accounts@polyfilm.example', 'Bill PF-1: rate is above the order', 'Dear Polyfilm team,\n\nOrder PO-22 is at ₹68 per sheet. Your bill PF-1 is at ₹72. The new rate has not been approved yet, so we are paying ₹4,01,200 at the order rate.\n\nPlease send a credit note for ₹23,600, or the written approval if you have one.' + SIGN)],
    },
  },
  'IWC-1': {
    steps: [
      open(B + 'IWC-1 Inkwell.jpg', 'Reading the bill to see the rate they charged.'),
      bill('Comparing the bill with the order and the goods receipt.', 'IWC-1', 'PO-23', 120, 505, 18, 71508, PLANT2),
      papers('Inkwell price revision', 'The rate is higher than the order. Looking for a price approval.'),
      open('contracts/PR-118 Inkwell UV ink price revision 28-11-2026.jpg', 'Reading the price approval: who signed it, and from which date.'),
    ],
    finish: {
      headline: 'The higher price was approved. The bill is right.',
      finding: 'The order says ₹480 and the bill says ₹505. Purchase approved ₹505 from 1 Dec in PR-118, and the bill is dated 10 Dec. The order was just not updated, so the bill can go to the payment run in full.',
      lines: [line('Rate', '₹480 on the old order', '₹505 approved from 1 Dec', 0, 'Approved'), line('Quantity', '120 kg accepted', '120 kg billed', 0, 'Agrees')],
      sure: 'high', sure_why: 'Signed approval, right item, right date.',
      evidence: [ev('contracts/PR-118 Inkwell UV ink price revision 28-11-2026.jpg', 'UV screen ink, black: 480 to 505, effective 01-12-2026, approved by the Purchase Head'), ev(B + 'IWC-1 Inkwell.jpg', '120 kg at ₹505, dated 10-12-2026')],
      actions: [act('rematch', 'Match again at the approved rate and pass to the payment run', 71508)],
    },
  },
  'IWC-2': {
    steps: [
      open(B + 'IWC-2 Inkwell.jpg', 'Reading the bill, with a close look at the tax details.'),
      bill('Checking the buyer details, order and receipt.', 'IWC-2', 'PO-24', 500, 500, 18, 295000, PLANT1),
      find('purchase_orders', 'PO-24', 'Checking which plant placed the order.'),
      calc('500 * 500 * 0.18', 'Working out the GST credit that would be at risk.'),
    ],
    finish: {
      headline: 'Billed to the wrong company. Needs a corrected bill.',
      finding: 'Plant 2 in Pune ordered and received the ink, but the bill is made out to the Bengaluru company with its GSTIN. If it is booked as it is, the GST credit of ₹45,000 may be refused. Goods and price are fine.',
      lines: [line('GSTIN on the bill', PLANT2, PLANT1, 45000, 'Wrong company'), line('Quantity and rate', '500 kg at ₹500', '500 kg at ₹500', 0, 'Agrees')],
      sure: 'high', sure_why: 'The GSTIN printed on the bill belongs to the other plant.',
      evidence: [ev(B + 'IWC-2 Inkwell.jpg', 'Buyer: SJS Enterprises Ltd, GSTIN 29AABCS1180F1ZQ, Bengaluru'), ev('purchase_orders', 'PO-24 was placed by Plant 2, Pune')],
      actions: [act('message', 'Ask Inkwell for a corrected bill', 0, 'accounts@inkwell.example', 'Bill IWC-2: please correct the buyer details', `Dear Inkwell team,\n\nYour bill IWC-2 for ₹2,95,000 is made out to SJS Enterprises Ltd, Bengaluru. The order PO-24 and the delivery were for SJS Decoplast Pvt Ltd, Pune, GSTIN ${PLANT2}.\n\nPlease cancel this bill and send a corrected one. We will process it on the day it arrives.` + SIGN)],
    },
  },
  'CCS-01': {
    steps: [
      open(B + 'CCS-01 ChromeChem.jpg', 'Reading the bill, including its e-invoice number.'),
      find('vendor_invoices', 'PO-25', 'Looking for other bills against the same order.'),
    ],
    finish: {
      headline: 'Same bill, sent twice. Already paid.',
      finding: 'This is CCS/1 again, written a little differently. Order, quantity, total and e-invoice number are the same, and that bill was paid under AP-15. Paying again would cost ₹1,06,200.',
      lines: [line('Bill number', 'CCS/1, paid', 'CCS-01', 0, 'Same bill'), line('E-invoice number', 'a7f3c9…61b9d3', 'a7f3c9…61b9d3', 0, 'Same'), line('Total', '₹1,06,200', '₹1,06,200', 106200, 'Do not pay')],
      sure: 'high', sure_why: 'One e-invoice number can only belong to one bill.',
      evidence: [ev(B + 'CCS-01 ChromeChem.jpg', 'IRN a7f3c91e5b20…'), ev('vendor_invoices', 'CCS/1, same IRN, status Paid, voucher AP-15')],
      actions: [act('reject_bill', 'Reject CCS-01 as a duplicate of CCS/1', 106200)],
    },
  },
  'MTW-1': {
    steps: [
      open(B + 'MTW-1 Mahalaxmi.jpg', 'Reading the bill. It is for a service, so there will be no goods receipt.'),
      papers('Mahalaxmi T-114', 'Looking for proof that the mould work was done and accepted.'),
      open('stores/Service acceptance Mahalaxmi tool T-114.jpg', 'Reading the acceptance: who signed it, and on which date.'),
      find('vendors', 'Mahalaxmi', 'The bill shows a micro enterprise number. Checking what our supplier record says.'),
    ],
    finish: {
      headline: 'The work was accepted. Pay by 31 Dec.',
      finding: 'The mould work was accepted by the tool room on 1 Dec, so the bill is due. The bill shows a micro enterprise with 30 days agreed, which ends on 31 Dec. Our supplier record says 60 days, so nobody would have seen the date coming.',
      lines: [line('Proof of work', 'No receipt in the ERP', 'Accepted on 01-12-2026', 0, 'Done'), line('Payment days', '60 days', '30 days, micro enterprise', 0, 'Record is wrong'), line('Pay by', '30 Jan', '31 Dec', 141600, 'Urgent')],
      sure: 'high', sure_why: 'Signed acceptance and the terms on the bill agree.',
      evidence: [ev('stores/Service acceptance Mahalaxmi tool T-114.jpg', 'Accepted on 01-12-2026 by V. Joshi, Tool Room Head'), ev(B + 'MTW-1 Mahalaxmi.jpg', 'Udyam number, 30 days from acceptance'), ev('vendors', 'Payment terms 60 days, MSME not filled')],
      actions: [act('change_record', 'Attach the acceptance and release the bill, due 31 Dec', 141600), act('change_record', 'Mark Mahalaxmi as a micro enterprise with 30 days')],
    },
  },
  'AR-3': {
    steps: [
      open(B + 'AR-3 Arvind Resins.jpg', 'Reading the bill.'),
      bill('Comparing the bill with the order and the goods receipt.', 'AR-3', 'PO-27', 1200, 250, 18, 354000, PLANT1),
      find('gst_2b_november', 'Arvind', 'Checking if the supplier reported this bill in the November GST list.'),
      calc('1200 * 250 * 0.18', 'Working out the GST credit that has to wait.'),
    ],
    finish: {
      headline: 'Pay on time, but hold ₹54,000 of GST credit.',
      finding: 'Order, receipt and bill agree, so the supplier should be paid by 2 Jan. But they have not reported this bill in GSTR-2B for November. Two of their other bills are there, this one is not. The credit should wait until they report it.',
      lines: [line('Quantity and rate', '1,200 kg at ₹250', '1,200 kg at ₹250', 0, 'Agrees'), line('GSTR-2B, November', 'Not on the list', 'GST of ₹54,000 billed', 54000, 'Credit waits')],
      sure: 'high', sure_why: 'The list has AR-1 and AR-2 from this supplier, but not AR-3.',
      evidence: [ev('gst_2b_november', 'Arvind Resins: AR-1 and AR-2 only'), ev(B + 'AR-3 Arvind Resins.jpg', 'IGST @18% 54,000.00')],
      actions: [act('rematch', 'Pass the bill to the payment run, due 2 Jan', 354000), act('change_record', 'Hold the GST credit until the supplier reports the bill', 54000), act('message', 'Ask Arvind Resins to report the bill', 54000, 'accounts@arvind.example', 'Please report bill AR-3 for GST', 'Dear Arvind Resins team,\n\nYour bill AR-3 of 18 November is not in our GSTR-2B for November. The GST on it is ₹54,000.\n\nPlease include it in your next GSTR-1. Your payment is on schedule for 2 January.' + SIGN)],
    },
  },
  'PO-28': {
    steps: [
      papers('Kaveri Polymers', 'Weekly check on paid bills. Looking for price changes this supplier agreed by email.'),
      open('mailbox/purchase/2026-10-03 Kaveri Polymers revised price BZ-2201.eml', 'Reading the email about the new price.'),
      find('purchase_orders', 'PO-28', 'Checking if the order was ever changed to the new price.'),
      find('vendor_invoices', 'PO-28', 'Listing every bill paid on this order since 1 October.'),
      find('credit_notes', 'Kaveri', 'Checking what the supplier has already given back.'),
      calc('(54 - 51.5) * 40000', 'Working out how much we overpaid on 40,000 pieces.'),
      calc('100000 - 30000', 'Taking off the credit note we already have.'),
      calc('70000 * 1.18', 'Adding the GST.'),
    ],
    finish: {
      headline: 'We kept paying an old price. ₹82,600 to get back.',
      finding: 'The supplier agreed ₹51.50 from 1 October by email, but the order still says ₹54. 14 bills matched that old order and were paid. That is ₹1,00,000 too much. ₹30,000 came back, so ₹70,000 plus GST is still open.',
      lines: [line('Rate', '₹54.00 on the order', '₹51.50 agreed from 1 Oct', 0, '₹2.50 too high'), line('Bills paid', '14 bills, 40,000 pieces', '₹2.50 on each piece', 100000, 'Overpaid'), line('Already returned', 'Credit note CN-0412', '₹30,000', 30000, 'Received')],
      sure: 'high', sure_why: 'The supplier wrote the new price and the date themselves.',
      evidence: [ev('mailbox/purchase/2026-10-03 Kaveri Polymers revised price BZ-2201.eml', 'Rs 51.50 per unit, effective 1 October 2026, for all supplies'), ev('vendor_invoices', '14 paid bills at ₹54'), ev('credit_notes', 'CN-0412, ₹30,000')],
      actions: [act('claim_money', 'Ask Kaveri for a credit note of ₹70,000 plus GST', 82600, 'sales@kaveripolymers.example', 'Credit note for the price difference since 1 October', 'Dear Kaveri Polymers team,\n\nYour email of 3 October agreed ₹51.50 per piece for bezel BZ-2201 from 1 October. Since then we have paid 14 bills, 40,000 pieces, at ₹54.00.\n\nThe difference is ₹1,00,000. You returned ₹30,000 with CN-0412. Please send a credit note for the remaining ₹70,000 plus GST, ₹82,600 in total.' + SIGN), act('change_record', 'Change the order rate to ₹51.50, so this stops')],
    },
  },
  'Bill JPC-2 Jyoti Plasto': {
    steps: [
      open('inbox/bills/Bill JPC-2 Jyoti Plasto.jpg', 'A new bill has arrived. Reading supplier, order, quantity, rate and tax.'),
      find('purchase_orders', 'PO-46', 'Looking up the order printed on the bill.'),
      bill('Comparing the new bill with the order and the goods receipt.', 'JPC-2', 'PO-46', 600, 230, 18, 162840, PLANT1),
    ],
    finish: {
      headline: 'New bill read and matched. No one needed.',
      finding: 'Jyoti Plasto Chem billed 600 kg at ₹230. The order and the goods receipt say the same. The bill goes to the payment run.',
      lines: [line('Quantity', '600 kg accepted', '600 kg billed', 0, 'Agrees'), line('Rate', '₹230', '₹230', 0, 'Agrees'), line('Total with GST', '₹1,62,840', '₹1,62,840', 0, 'Agrees')],
      sure: 'high', sure_why: 'All three papers agree.', evidence: [ev('inbox/bills/Bill JPC-2 Jyoti Plasto.jpg', '600 kg at 230.00, total 1,62,840.00'), ev('goods_receipts', 'GRN-35, 600 accepted')],
      actions: [act('rematch', 'Book the bill and pass it to the payment run', 162840)],
    },
  },
  'Bill VA-4 Vikas Adhesives': {
    steps: [
      open('inbox/bills/Bill VA-4 Vikas Adhesives.jpg', 'A new bill has arrived. Reading supplier, order, quantity, rate and tax.'),
      bill('Comparing the new bill with the order and the goods receipt.', 'VA-4', 'PO-47', 800, 145, 18, 136880, PLANT2),
      calc('760 * 145 * 1.18', 'Working out what to pay for the 760 rolls that were fine.'),
      calc('40 * 145 * 1.18', 'Working out the credit note for the 40 damaged rolls.'),
    ],
    finish: {
      headline: '40 rolls arrived damaged. Pay for 760.',
      finding: 'The bill is for 800 rolls. Stores set aside 40 rolls that were damaged on the way. Pay ₹1,30,036 now and ask for a credit note of ₹6,844.',
      lines: [line('Quantity', '760 rolls accepted', '800 rolls billed', 6844, '40 too many'), line('Rate', '₹145', '₹145', 0, 'Agrees')],
      sure: 'high', sure_why: 'Stores wrote the reason on the receipt.', evidence: [ev('goods_receipts', 'GRN-36: 40 rolls damaged in transit, set aside')],
      actions: [act('pay_part', 'Pay for the 760 good rolls', 130036), act('claim_money', 'Ask Vikas Adhesives for a credit note for 40 rolls', 6844, 'accounts@vikas.example', 'Bill VA-4: credit note needed for 40 rolls', 'Dear Vikas Adhesives team,\n\n40 of the 800 rolls on your bill VA-4 arrived damaged and were set aside (receipt GRN-36).\n\nPlease send a GST credit note for ₹6,844. Payment for 760 rolls, ₹1,30,036, is moving ahead.' + SIGN)],
    },
  },

  // ---------------------------------------------------------------- customer payments
  'RCPT-1': {
    steps: [
      open('inbox/customer-payments/Apex payment advice 18-12-2026.jpg', 'Reading the payment advice to list every deduction.'),
      papers('Apex Motors', 'Collecting the customer’s papers for each deduction.'),
      open(X + 'JIR-3318 joint inspection, line rejection 5101.jpg', '5101, line rejection. Checking if our own engineer agreed.'),
      open(X + 'AM-GRN-560498 second receipt.jpg', '5102, shortage. They say 300 pieces short. Checking for a later receipt.'),
      open(X + 'Payment advice October.jpg', '5103, quality claim QC-CLM-0877. Checking if it was already taken in October.'),
      open(X + 'PA-118 price amendment.jpg', '5104, lower price. Checking from which date it applies.'),
      find('customer_invoices', '4390', '5104 again. Checking when those goods left our plant.'),
      open(X + 'DN-AM-5105 raw material price.jpg', '5105, raw material price. Looking for the working behind it.'),
      open(X + 'RC-2231 bin return slip.jpg', '5106, bins. Checking the return slip.'),
      open(X + 'DN-AM-5107 warranty.jpg', '5107, warranty. Looking for the failure report.'),
      open(X + 'PA-2209 price approval.jpg', 'One more paper: a price increase they approved. Checking if we billed it.'),
      find('customer_invoices', 'AM-EM-1190', 'Listing what we billed for that part since 1 September.'),
      calc('200 * 100 * 1.18', 'The 200 pieces that did arrive, with GST.'),
      calc('23600 + 11800 + 47200 + 18000', 'Adding up the deductions that are wrong.'),
      calc('70800 + 35000', 'Adding up the deductions without papers.'),
      calc('23600 + 11800 + 10000', 'Adding up what is right, with TDS.'),
      calc('19200 * 3 * (64.5 - 62) * 1.18', 'Working out the price increase we never billed, with GST.'),
    ],
    finish: {
      headline: 'Apex cut ₹2,51,800. ₹1,00,600 of it is wrong.',
      finding: 'Four deductions are wrong and we hold the proof. Two came without papers. The rest is fair. While checking, one more thing came up: Apex approved a higher price from 1 September and we never billed it, ₹1,69,920 with GST.',
      lines: [
        line('5101 Line rejection', 'Our engineer signed', '100 pieces, plating blister', 23600, 'Accept'),
        line('5102 Shortage, 100 pieces', '4,900 received in all', '5,000 billed', 11800, 'Accept'),
        line('5102 Shortage, 200 pieces', 'Second receipt 560498', 'Entered late, on 9 Dec', 23600, 'Dispute'),
        line('5103 Quality claim', 'Taken in October', 'Same claim QC-CLM-0877', 11800, 'Dispute'),
        line('5104 Price cut', 'Goods left on 24 Oct', 'New price from 1 Nov', 47200, 'Dispute'),
        line('5105 Raw material price', 'No working attached', 'Formula not shown', 70800, 'Ask for proof'),
        line('5106 Bins not returned', 'Slip stamped, 36 bins', 'Returned to their Plant 2', 18000, 'Dispute'),
        line('5107 Warranty', 'No failure report', '7 claims', 35000, 'Ask for proof'),
        line('TDS', '0.1% on ₹1 crore', '₹10,000', 10000, 'Tax credit'),
        { ...line('Price increase we never billed', 'Billed at ₹62.00', '₹64.50 approved from 1 Sept', 169920, 'Bill it'), extra: true },
      ],
      sure: 'high', sure_why: 'Every dispute rests on Apex’s own papers. Warranty needs a quality engineer.',
      evidence: [ev(X + 'PA-118 price amendment.jpg', 'Applies to dispatches from 01-11-2026'), ev(X + 'AM-GRN-560498 second receipt.jpg', '200 pcs received, cumulative 4,900'), ev(X + 'Payment advice October.jpg', 'DN-AM-4961, QC-CLM-0877, 11,800'), ev(X + 'RC-2231 bin return slip.jpg', 'Received: 36 bins, Apex Plant 2 stores'), ev(X + 'PA-2209 price approval.jpg', '₹62.00 to ₹64.50 from 01-09-2026, supplier to raise a supplementary invoice')],
      actions: [
        act('claim_money', 'Dispute 5102: 200 panels did arrive', 23600, 'vendorpayments@apexmotors.example', 'DN-AM-5102: ₹23,600 to pay back', 'Dear Apex Motors team,\n\nYou took ₹35,400 for 300 missing panels. 200 of them are on your own receipt AM-GRN-560498. We accept the other 100.\n\nPlease pay back ₹23,600. The receipt is attached.' + SIGN),
        act('claim_money', 'Dispute 5103: this claim was taken twice', 11800, 'vendorpayments@apexmotors.example', 'DN-AM-5103: ₹11,800 to pay back', 'Dear Apex Motors team,\n\nQuality claim QC-CLM-0877 was already taken from your October payment, debit note DN-AM-4961.\n\nPlease pay back ₹11,800. Your October payment advice is attached.' + SIGN),
        act('claim_money', 'Dispute 5104: the old price was right', 47200, 'vendorpayments@apexmotors.example', 'DN-AM-5104: ₹47,200 to pay back', 'Dear Apex Motors team,\n\nYour price change PA-118 is for goods sent from 1 November. The goods on invoice 4390 left our plant on 24 October, so the old price is right.\n\nPlease pay back ₹47,200. PA-118 and our dispatch record are attached.' + SIGN),
        act('claim_money', 'Dispute 5106: all 36 bins came back', 18000, 'vendorpayments@apexmotors.example', 'DN-AM-5106: ₹18,000 to pay back', 'Dear Apex Motors team,\n\nAll 36 bins went back to your Plant 2 on 12 November. Your stores stamped return slip RC-2231.\n\nPlease pay back ₹18,000. The slip is attached.' + SIGN),
        act('claim_money', 'Bill the price increase Apex approved', 169920, 'vendorpayments@apexmotors.example', 'Supplementary invoice under PA-2209', 'Dear Apex Motors team,\n\nYour approval PA-2209 raised the price of AM-EM-1190 from ₹62.00 to ₹64.50 from 1 September. We billed 57,600 pieces at the old price.\n\nOur supplementary invoice for ₹1,44,000 plus GST, ₹1,69,920 in total, is attached.' + SIGN),
        act('message', 'Ask for the working behind 5105', 70800, 'vendorpayments@apexmotors.example', 'DN-AM-5105: please send the working', 'Dear Apex Motors team,\n\nYou took ₹70,800 for raw material price. The formula is not shown and the annexure is missing.\n\nPlease send the index and the conversion working. We will reply within two days of receiving them.' + SIGN),
        act('message', 'Ask for the failure report on 5107', 35000, 'vendorpayments@apexmotors.example', 'DN-AM-5107: please send the failure report', 'Dear Apex Motors team,\n\nYou took ₹35,000 for seven warranty claims, but no failure analysis was attached.\n\nPlease send it. We will reply within two days of receiving it.' + SIGN),
        act('change_record', 'Accept 5101, our engineer signed for it', 23600),
        act('change_record', 'Accept 5102 for the 100 pieces that are missing', 11800),
        act('change_record', 'Book the TDS as a tax credit', 10000),
      ],
    },
  },

  // ---------------------------------------------------------------- supplier statements
  'Pinnacle Mouldtech Pvt Ltd': {
    steps: [
      open('inbox/statements/Pinnacle Mouldtech statement 15-12-2026.jpg', 'Reading the supplier’s statement line by line.'),
      find('vendor_ledger', 'Pinnacle', 'Reading our own ledger for the same period.'),
      find('vendor_invoices', 'Pinnacle', 'INV-203 is not in our ledger. Checking if the bill is stuck somewhere.'),
      open(P + 'INV-203 tax invoice.jpg', 'Reading INV-203 to see why it is on hold.'),
      find('goods_receipts', 'PO-4401', 'The order number on it looks wrong. Checking which order these goods came on.'),
      open(P + 'INV-202 tax invoice.jpg', 'INV-202 and INV-202-R look alike. Checking the e-invoice number.'),
      open(P + 'CN-009 credit note.jpg', 'We show ₹35,400 as owed. Checking credit note CN-009.'),
      open(P + 'PAY-312 remittance advice.jpg', 'Checking if we already took that ₹35,400 off a payment.'),
      find('bank_payments_sent', 'Pinnacle', 'Finding payments that left our bank but are missing on their side.'),
      open('mailbox/purchase/2026-12-03 Pinnacle rate request BH-118.eml', 'CLM-017 is a rate increase. Checking if Purchase agreed.'),
      find('gst_2b_november', 'Pinnacle', 'Checking if their November bills are reported for GST.'),
      calc('554200 - 35400', 'Working out the difference to explain.'),
      calc('20000 + 50000 + 117900', 'Adding up the three payments missing on their statement.'),
      calc('236000 + 118000 + 187900 + 11800 + 500 - 35400', 'Checking that every rupee of the difference is explained.'),
      calc('7500 * 20 * 0.18', 'Working out the GST on INV-204, which is not reported.'),
    ],
    finish: {
      headline: 'We owe one bill, ₹2,36,000. Pay by 28 Dec.',
      finding: 'The supplier says ₹5,54,200, our ledger says ₹35,400. The only real debt is INV-203. It has been on hold with no owner since 14 Nov because it carries the wrong order number. Pinnacle is a small enterprise, so the 45 days end on 28 Dec.',
      lines: [
        line('INV-203', 'On hold, no owner', 'Goods accepted on 13 Nov', 236000, 'We owe'),
        line('INV-202-R', 'One e-invoice only', 'INV-202 listed twice', 118000, 'Not owed'),
        line('Three payments', 'Left our bank', 'Not on their statement', 187900, 'Not owed'),
        line('CLM-017 rate increase', 'Order firm at ₹20', 'Purchase said do not bill', 11800, 'Not owed'),
        line('TDS on INV-201', 'Taken by us', 'Not recorded by them', 500, 'Not owed'),
        line('Credit note CN-009', 'Never booked', 'Sent to the Plant 2 mailbox', 35400, 'Book it'),
        line('INV-204 GST', 'Not in GSTR-2B', '₹27,000 of credit', 27000, 'Credit at risk'),
      ],
      sure: 'high', sure_why: 'The six lines add up to the full difference of ₹5,18,800.',
      evidence: [ev(P + 'INV-203 tax invoice.jpg', 'Buyer PO-4410, 10,000 pcs, ₹2,36,000. Your GRN 7821'), ev(P + 'GRN-7821 signed receipt.jpg', 'PO-4401 line 2, 10,000 pcs accepted'), ev(P + 'PAY-312 remittance advice.jpg', 'Less: rejection RN-3391, 35,400'), ev(P + 'Udyam certificate.jpg', 'Type of enterprise: SMALL'), ev('bank_payments_sent', '₹20,000, ₹50,000 and ₹1,17,900 credited')],
      actions: [
        act('change_record', 'Move INV-203 to order PO-4401 and release it, due 28 Dec', 236000),
        act('change_record', 'Book credit note CN-009, so ₹35,400 is not paid twice', 35400),
        act('message', 'Send Pinnacle the corrections to their statement', 0, 'accounts@pinnaclemould.example', 'Your statement to 15 December: corrections', 'Dear Pinnacle Mouldtech team,\n\nWe agree that we owe ₹2,36,000 for INV-203. It is being released for payment by 28 December.\n\nPlease correct your statement:\n1. INV-202-R is the same bill as INV-202 (₹1,18,000).\n2. Three payments are missing (₹1,87,900). The bank references are HDFCH26271803311, HDFCH26305300871 and HDFCH26349918530.\n3. CLM-017 (₹11,800) was not approved. The order rate is firm.\n4. TDS of ₹500 on INV-201 is not recorded.\n\nPlease also report INV-204 in your GSTR-1. The GST on it is ₹27,000.' + SIGN),
      ],
    },
  },

  // ---------------------------------------------------------------- order checks
  'PO-2': {
    steps: [
      find('price_lists', 'emblem substrate', 'Checking the order rate against the price list.'),
      papers('Shreeji Moulders', 'Looking for a newer price in emails and contracts.'),
      open('mailbox/purchase/2026-11-20 Shreeji Moulders revised quotation.eml', 'Reading the email thread about a revised rate.'),
      find('material_plan', 'emblem substrate', 'Checking that the plan needs 40,000 pieces.'),
      find('vendor_invoices', 'Shreeji', 'Checking if bills since 1 December were paid at the old rate too.'),
      calc('40000 * (12.8 - 12.2)', 'The difference on this order.'),
      calc('(12000 + 15000 + 8000) * (12.8 - 12.2)', 'The difference on the three bills already paid.'),
      calc('21000 * 1.18', 'Adding GST to the amount to claim.'),
    ],
    finish: {
      headline: 'The agreed price is not on the order.',
      finding: 'The supplier offered ₹12.20 from 1 December and our buyer accepted by email. The price list was never updated, so this order still says ₹12.80. Three December bills were also paid at the old rate.',
      lines: [line('Rate', '₹12.80 on the order', '₹12.20 agreed by email', 24000, '₹0.60 too high'), line('Quantity', '40,000 in the plan', '40,000 ordered', 0, 'Agrees'), line('Volume condition', 'Above 30,000 a month', '40,000 ordered', 0, 'Met'), line('Paid since 1 Dec', '3 bills, 35,000 pieces', 'Paid at ₹12.80', 21000, 'Claim back')],
      sure: 'high', sure_why: 'Our buyer accepted the rate in writing.',
      evidence: [ev('mailbox/purchase/2026-11-20 Shreeji Moulders revised quotation.eml', 'Accepted. Please supply at Rs 12.20 per piece from 01-12-2026'), ev('price_lists', 'TA-114 still ₹12.80, last changed 1 April')],
      actions: [act('change_record', 'Change the order rate to ₹12.20 before it goes out', 24000), act('change_record', 'Update price list TA-114 to ₹12.20 from 1 December'), act('claim_money', 'Ask Shreeji for a credit note on three paid bills', 24780, 'sales@shreeji.example', 'Credit note for three December bills', 'Dear Mr. Patil,\n\nWe agreed ₹12.20 per piece from 1 December. Three bills since then (SM-2, 1912 and 1947, 35,000 pieces) were billed and paid at ₹12.80.\n\nPlease send a credit note for ₹21,000 plus GST, ₹24,780 in total. Order PO-2 will carry the new rate.' + SIGN)],
    },
  },
  'PO-3': {
    steps: [
      papers('Vardhman Alloys aluminium', 'No price list for this item. Looking for the contract.'),
      open('contracts/RC-AL-07 Vardhman Alloys rate contract.jpg', 'Reading how the contract sets the price.'),
      open('contracts/RC-AL-07 Annexure B aluminium base price.jpg', 'Reading the aluminium base price for November.'),
      find('purchase_orders', 'Vardhman', 'Checking other orders with the same rate.'),
      find('material_plan', 'Aluminium sheet', 'Checking the quantity against the plan.'),
      calc('230 + 45', 'Working out the December rate from the contract formula.'),
      calc('8000 * (290 - 275)', 'The difference on this order.'),
      calc('3000 * (290 - 275)', 'The same mistake on the open order PO-62.'),
    ],
    finish: {
      headline: 'Metal price fell. The order still has the old rate.',
      finding: 'The contract sets the rate each month: last month’s aluminium price plus ₹45. For December that is ₹230 + ₹45 = ₹275. The buyer copied ₹290 from the November order. Another open order has the same mistake.',
      lines: [line('Rate', '₹290 on the order', '₹275 by the contract', 120000, '₹15 too high'), line('Quantity', '8,000 kg in the plan', '8,000 kg ordered', 0, 'Agrees'), line('Open order PO-62', '₹290', '₹275 by the contract', 45000, 'Same mistake')],
      sure: 'high', sure_why: 'The formula and the November price are both in the signed contract papers.',
      evidence: [ev('contracts/RC-AL-07 Vardhman Alloys rate contract.jpg', 'Average base price of the previous month plus ₹45.00 per kg'), ev('contracts/RC-AL-07 Annexure B aluminium base price.jpg', 'November 2026: 230.00, used for POs in December')],
      actions: [act('change_record', 'Change this order to ₹275 per kg', 120000), act('change_record', 'Change open order PO-62 to ₹275 per kg', 45000)],
    },
  },
  'PO-4': {
    steps: [
      find('price_lists', 'HI-121', 'Checking the order rate against the price list.'),
      find('material_plan', 'HI-121', 'Checking how much the latest plan really needs.'),
      papers('ABS_plan_Dec', 'The order quantity came from an Excel sheet. Finding that sheet.'),
      open("planning/ABS_plan_Dec_v2 buyer's sheet.jpg", 'Reading the buyer’s sheet to see where 10,000 kg came from.'),
      calc('18000 + 3000 - 7000 - 5000 - 3000', 'Working out the real need from the plan.', 'kg'),
      calc('(10000 - 6000) * 155', 'The value of the material we do not need yet.'),
    ],
    finish: {
      headline: 'The plan needs 6,000 kg, not 10,000.',
      finding: 'The buyer used an Excel sheet from 2 December. Since then the customer cut the schedule and another 3,000 kg was ordered. 4,000 kg, worth ₹6,20,000, would sit in stock. That is cash tied up, not a saving.',
      lines: [line('Quantity', '6,000 kg in the plan', '10,000 kg ordered', 620000, '4,000 too many'), line('Rate', '₹155', '₹155', 0, 'Agrees'), line('January need', '18,000 kg after the change', '22,000 kg in the old sheet', 0, 'Out of date'), line('Coming in', '8,000 kg on two orders', '5,000 kg in the old sheet', 0, 'One order missed')],
      sure: 'high', sure_why: 'The plan ran on 24 Dec. The sheet is from 2 Dec.',
      evidence: [ev('material_plan', 'Planned order PL-77790: 6,000 kg'), ev("planning/ABS_plan_Dec_v2 buyer's sheet.jpg", 'Saved 02-12-2026, to order 10,000 kg')],
      actions: [act('change_record', 'Reduce the order to 6,000 kg', 620000), act('ask_colleague', 'Ask Planning to confirm the January need', 0, 'Planning', 'PO-4: is 6,000 kg enough for January?', 'The plan of 24 Dec shows 6,000 kg to order for ABS resin HI-121. The buyer’s sheet of 2 Dec says 10,000 kg. Can you confirm 6,000 kg is right after the schedule change of 15 Dec?')],
    },
  },
  'PO-5': {
    steps: [
      find('price_lists', 'Printed corrugated', 'Checking the order rate against the price list.'),
      find('vendors', 'Om Sai', 'Checking the payment days on the supplier record.'),
      papers('Om Sai Cartons', 'Looking for the signed agreement.'),
      open('contracts/Om Sai Cartons Udyam certificate and supply agreement.jpg', 'Reading the enterprise type and the agreed payment days.'),
    ],
    finish: {
      headline: 'Payment days are wrong for a small supplier.',
      finding: 'Our record says 60 days. The signed agreement says 30, and the law allows at most 45 for a small enterprise. The price is fine. There is no saving here, it only avoids interest on late payment.',
      lines: [line('Payment days', '60 days', '30 days in the agreement', 0, 'Too long'), line('Rate', '₹18', '₹18', 0, 'Agrees'), line('Supplier type', 'Small', 'Udyam certificate: Small', 0, 'Agrees')],
      sure: 'high', sure_why: 'The signed agreement states the days.', evidence: [ev('contracts/Om Sai Cartons Udyam certificate and supply agreement.jpg', 'Payment within 30 days from the date of acceptance of goods')],
      actions: [act('change_record', 'Set 30 days on this order and on the supplier record')],
    },
  },
  'PO-6': {
    steps: [
      papers('PF-50 film', 'No price list for this supplier. Looking for a contract for this film.'),
      open('contracts/RC-PF-03 group rate contract PF-50 film.jpg', 'Reading the group contract and the list of approved suppliers.'),
      calc('50000 * (7.8 - 7.2)', 'The difference if the contract supplier is used.'),
    ],
    finish: {
      headline: 'A cheaper contract supplier exists.',
      finding: 'The group contract covers this film with Surya Films at ₹7.20 for all plants. This order goes to Flexi Films at ₹7.80. Both are approved by Quality. Purchase and Quality should decide, cheaper is not always right.',
      lines: [line('Rate', '₹7.80, Flexi Films', '₹7.20, Surya Films contract', 30000, '₹0.60 higher'), line('Quality approval', 'Flexi approved', 'Surya approved', 0, 'Both fine'), line('Delivery', 'Needed by 8 Jan', 'Surya needs 7 days', 0, 'In time')],
      sure: 'medium', sure_why: 'The price is clear. There may be a reason for the choice that is not on paper.', evidence: [ev('contracts/RC-PF-03 group rate contract PF-50 film.jpg', 'Surya Films, Rs 7.20 per metre, landed, valid to 30-09-2027')],
      actions: [act('change_record', 'Move the order to Surya Films at ₹7.20', 30000)],
    },
  },
  'PO-7': {
    steps: [
      find('price_lists', 'BT-40', 'Checking the order rate against the price list.'),
      papers('Bondtech', 'Looking for contract terms with this supplier.'),
      open('contracts/Bondtech Adhesives addendum 2 volume rebate.jpg', 'Reading the rebate terms.'),
      find('purchases_this_year', 'Bondtech', 'Checking how much we bought this year.'),
      calc('9750000 + 500000', 'Purchases for the year with this order.'),
      calc('10250000 * 0.02', 'The rebate at 2%.'),
    ],
    finish: {
      headline: 'The order is fine. A 2% rebate would be missed.',
      finding: 'This order takes the year past ₹1 crore with Bondtech. The signed addendum then gives 2% back on all purchases of the year. Nobody set it up in the ERP, so nobody would claim it. It is expected, not earned yet.',
      lines: [line('Rate', '₹250', '₹250', 0, 'Agrees'), line('Purchases this year', '₹97,50,000 so far', '₹1,02,50,000 with this order', 0, 'Past ₹1 crore'), line('Rebate', 'Not set up', '2% on the whole year', 205000, 'Expected')],
      sure: 'high', sure_why: 'The addendum is signed. The amount depends on the final year total.', evidence: [ev('contracts/Bondtech Adhesives addendum 2 volume rebate.jpg', 'Rebate of 2% on ALL purchases of the year above Rs 1,00,00,000'), ev('purchases_this_year', 'Rebate set up: No')],
      actions: [act('change_record', 'Set up the 2% rebate for Bondtech in the ERP', 205000)],
    },
  },
  'PO-8': {
    steps: [
      papers('Accura QT-AT-0915', 'Finding the quotation behind this order.'),
      open('contracts/QT-AT-0915 Accura Toolings quotation.jpg', 'Reading the quotation.'),
      find('purchase_orders', 'PR-5521', 'Checking for other orders on the same requisition.'),
      calc('940000 + 960000', 'Adding both orders for the one mould.'),
    ],
    finish: {
      headline: 'One mould, two orders. Needs the CFO.',
      finding: 'This order and PO-65 come from the same quotation and requisition. Each is under the ₹10,00,000 limit, together they are ₹19,00,000. There may be a good reason, so this is for review, not blame.',
      lines: [line('This order', 'Insert kit', '₹9,60,000', 960000, 'Under the limit'), line('PO-65', 'Mould body, approved 4 Dec', '₹9,40,000', 940000, 'Under the limit'), line('Together', 'Limit ₹10,00,000', '₹19,00,000', 1900000, 'Over the limit')],
      sure: 'high', sure_why: 'Same quotation, same requisition PR-5521.', evidence: [ev('contracts/QT-AT-0915 Accura Toolings quotation.jpg', 'Total for the mould 19,00,000, PR-5521 (one requirement)'), ev('purchase_orders', 'PO-65 and PO-8 both show PR-5521')],
      actions: [act('cfo_approval', 'Approve both orders together as one requirement', 1900000)],
    },
  },
  'PO-9': {
    steps: [
      find('price_lists', 'FILM-IMD-077', 'Checking the order rate against the price list.'),
      find('material_plan', 'FILM-IMD-077', 'Checking if the plan needs this film.'),
      open('contracts/SA-IMD-22 Graphix schedule releases.jpg', 'Reading the deliveries already agreed with this supplier.'),
    ],
    finish: {
      headline: 'This film is already on its way.',
      finding: 'The schedule with Graphix already brings 20,000 sheets on 26 December for the same need. This order was raised from an Excel list and would bring them twice. Planning should confirm before it is withdrawn.',
      lines: [line('Need', '20,000 sheets', '20,000 already coming, R-15', 0, 'Covered'), line('This order', 'Same item, same plant', '20,000 sheets at ₹12', 240000, 'Not needed')],
      sure: 'high', sure_why: 'Same item, quantity and date as release R-15.', evidence: [ev('contracts/SA-IMD-22 Graphix schedule releases.jpg', 'R-15, 26-12-2026, 20,000, Confirmed'), ev('material_plan', 'Nothing to order')],
      actions: [act('change_record', 'Withdraw this order', 240000), act('ask_colleague', 'Ask Planning to confirm', 0, 'Planning', 'PO-9: can we withdraw it?', 'Release R-15 already brings 20,000 sheets of FILM-IMD-077 on 26 Dec. PO-9 is for the same quantity and plant. Can we withdraw it?')],
    },
  },
};
