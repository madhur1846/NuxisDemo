// Which places on the papers belong to which line of a saved answer, and which action deals with it (its number in the list, from 0).
// The sentence says what has to be shown for this line. The first place is the one that opens when a person clicks the line. The names are the titles in marks.ts.
type Link = [places: string[], action: number | undefined, prove: string];

export const LINKS: Record<string, Record<string, Link>> = {
  'PRP-1': {
    Quantity: [['20 kg too much', '20 kg set aside', '980 accepted, 20 in quarantine'], 1, 'Only 980 kg were accepted, so 20 kg must not be paid.'],
    Quality: [['Why 20 kg failed', '20 kg set aside'], 1, 'The 20 kg failed the quality check, so setting them aside was right.'],
  },
  'PF-1': { Rate: [['₹4 above the order', 'The rate we ordered at'], 0, 'We ordered at ₹68, not ₹72.'], Approval: [['Only the supplier says this'], 1, 'Nobody at our company said yes to the new rate.'] },
  'IWC-1': { Rate: [['Higher than the order, but approved', 'The approved rate', 'Signed by Purchase', 'Old rate on our order'], 0, 'Purchase approved ₹505 before this bill came.'] },
  'IWC-2': { 'GSTIN on the bill': [['GSTIN of the wrong company', 'Plant 2 placed the order', 'This credit is at risk'], 0, 'Plant 2 in Pune bought the ink, not Bengaluru.'] },
  'CCS-01': {
    'Bill number': [['Same bill number, written differently', 'Already paid'], 0, 'CCS-01 and CCS/1 are the same bill.'],
    'E-invoice number': [['Same e-invoice number as a paid bill', 'The same number on the paid bill'], 0, 'Both bills carry one e-invoice number, so there was only one sale.'],
    Total: [['Do not pay this again', 'Already paid'], 0, 'The ₹1,06,200 was already paid.'],
  },
  'MTW-1': {
    'Proof of work': [['Proof that the work is done'], 0, 'The work was done and accepted.'],
    'Payment days': [['60 days is wrong', '30 days, not 60', 'A micro enterprise', 'Supplier type is missing'], 1, 'The supplier is a micro enterprise with 30 days in writing.'],
    'Pay by': [['30 days, not 60', 'Proof that the work is done'], 0, 'The 30 days start on the day the work was accepted.'],
  },
  'AR-3': { 'GSTR-2B, November': [['The supplier has not reported this GST', 'AR-3 is not on this list'], 1, 'The supplier has not reported this bill, so the credit cannot be taken yet.'] },
  'PO-28': {
    Rate: [['Old price, never changed', 'The new price, in the supplier’s own words'], 1, 'The supplier agreed to ₹51.50 from 1 October.'],
    'Bills paid': [['Paid at the old price'], 0, 'We paid all 14 bills at the old rate.'],
    'Already returned': [['₹30,000 already came back'], 0, '₹30,000 of it already came back, so we ask only for the rest.'],
  },
  'Bill VA-4 Vikas Adhesives': { Quantity: [['40 rolls too many', '40 rolls set aside'], 1, 'Only 760 rolls were accepted.'] },

  'RCPT-1': {
    '5101 Line rejection': [['This one is fair', 'We accepted this defect'], 7, 'Our own engineer agreed that 100 pieces were bad.'],
    '5102 Shortage, 100 pieces': [['₹23,600 of this is wrong', '200 pieces did arrive'], 8, 'Even with the late receipt, 100 pieces are missing. This part is fair.'],
    '5102 Shortage, 200 pieces': [['₹23,600 of this is wrong', '200 pieces did arrive', 'Why they missed it'], 0, 'Apex did receive 200 of the 300 pieces they call missing.'],
    '5103 Quality claim': [['Taken twice', 'Already taken in October'], 1, 'Apex already took this same claim in October.'],
    '5104 Price cut': [['New price used too early', 'Start date of the new price', 'Left our plant on 24 October'], 2, 'These goods left our plant before the new price started.'],
    '5105 Raw material price': [['No proof for this one', 'The formula is missing', 'The annexure is missing'], 5, 'Apex has to show how they got to ₹70,800. Without the formula nobody can check it.'],
    '5106 Bins not returned': [['The bins were returned', 'All 36 bins came back'], 3, 'All 36 bins went back to Apex, and Apex signed for them.'],
    '5107 Warranty': [['No failure report', 'The report is missing'], 6, 'Apex has to show what failed. Without the report nobody can say if it is our fault.'],
    TDS: [['TDS, not a loss'], 9, 'This is tax at 0.1%, not a cut. We get it back as a credit.'],
    'Price increase we never billed': [['A higher price we never billed', 'From 1 September', 'Billed at the old price'], 4, 'Apex approved ₹64.50 from 1 September and we still billed ₹62.00.'],
  },

  'Pinnacle Mouldtech Pvt Ltd': {
    'INV-203': [['This one is right. We owe it', 'Wrong order number', 'The right order number', 'Stuck since 14 November', 'Why 28 December is the last day', 'A small enterprise'], 0, 'The goods came in and were accepted, so we really owe this bill.'],
    'INV-202-R': [['Same bill, listed twice', 'The only bill for these goods'], 2, 'INV-202 and INV-202-R are one bill, listed twice.'],
    'Three payments': [['₹20,000 too high', 'Paid, but not on their statement'], 2, 'All three payments left our bank, but their statement does not have them.'],
    'CLM-017 rate increase': [['Nobody agreed to this', 'Purchase said no for now'], 2, 'Nobody at our company agreed to a higher rate.'],
    'TDS on INV-201': [['We owe ₹2,36,000, not this'], 2, 'We took this as tax, so it is not an open amount.'],
    'Credit note CN-009': [['Right, but we never booked it', 'Sent to the wrong mailbox', 'Already taken off this payment'], 1, 'The credit note is real and we already took it off a payment.'],
    'INV-204 GST': [['INV-204 is not on this list'], 2, 'The supplier has not reported INV-204, so ₹27,000 of credit is at risk.'],
  },

  'PO-2': {
    Rate: [['₹0.60 too high', 'Our buyer accepted the lower price', 'The price list was never changed'], 0, 'The supplier and our buyer agreed on ₹12.20.'],
    'Volume condition': [['Our buyer accepted the lower price'], undefined, 'The lower price holds only from a certain quantity, and we are above it.'],
    'Paid since 1 Dec': [['Paid at the old price'], 2, 'Three bills were paid at the old price after the new one had started.'],
  },
  'PO-3': { Rate: [['₹15 per kg too high', 'The first part of the rate', 'The second part of the rate'], 0, 'By the contract formula the rate is ₹275.'], 'Open order PO-62': [['Same mistake on this order'], 1, 'The same contract rate holds for PO-62 too.'] },
  'PO-4': {
    Quantity: [['4,000 kg too much', 'What the plan needs'], 0, 'The current plan needs only 6,000 kg.'],
    'January need': [['Old number', 'This sheet is three weeks old'], 1, 'The customer changed the schedule after this order was made.'],
    'Coming in': [['One order is missing here'], 0, 'More material is already on its way than the request counted.'],
  },
  'PO-5': { 'Payment days': [['60 days is too long', 'What we signed'], 0, 'We signed 30 days with this supplier.'], 'Supplier type': [['A small enterprise'], undefined, 'The supplier is a small enterprise, so the law limits the payment days.'] },
  'PO-6': { Rate: [['₹0.60 more than the group contract', 'The contract rate'], 0, 'The group contract has the same film at ₹7.20.'], 'Quality approval': [['Quality approved this supplier'], undefined, 'Quality approved the contract supplier too.'] },
  'PO-7': { 'Purchases this year': [['₹97,50,000 so far', '2% back on the whole year'], undefined, 'With this order we go past ₹1 crore for the year.'], Rebate: [['The rebate is not set up', '2% back on the whole year'], 0, 'The contract gives 2% back, and nobody has set it up.'] },
  'PO-8': { 'This order': [['Two orders for one requisition'], 0, 'This order and PO-65 come from one request.'], 'PO-65': [['Two orders for one requisition'], 0, 'PO-65 was approved for the same request.'], Together: [['Over the limit', 'It is one need', 'The approval limit'], 0, 'Together the two orders are above the approval limit.'] },
  'PO-9': { Need: [['Already confirmed', 'The plan has no open need'], 1, 'The 20,000 sheets are already coming on another order.'], 'This order': [['These sheets are already coming', 'Already confirmed'], 0, 'This order buys the same sheets a second time.'] },
};
