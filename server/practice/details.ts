// The longer explanation of a line, for its own page: what happened, the sum step by step, and what happens if nobody acts.
// The saved cases have their own text. Lines that were checked with fixed rules get it from their own numbers.
import type { Detail, ItemDetail, Line } from '../../shared/types.ts';

const d = (story: string, risk: string, ...sum: Detail['sum']): Detail => ({ story, risk, sum });

export const DETAILS: Record<string, Record<string, Detail>> = {
  'PRP-1': {
    Quantity: d('Pune Resins sent 1,000 kg of ABS resin on 12 December, and all of it arrived. Stores accepted 980 kg and moved 20 kg to the quarantine bay. The bill still asks for the full 1,000 kg. So the supplier did deliver it, but 20 kg of it cannot be used.',
      'The ERP keeps the whole bill on hold, so the supplier also waits for the 980 kg that are fine. If somebody releases it as it is, we pay ₹4,248 for material we send back.',
      ['The bill', '1,000 kg × ₹180 + 18% GST', '₹2,12,400'], ['What we accepted', '980 kg × ₹180 + 18% GST', '₹2,08,152'], ['Too much on the bill', '₹2,12,400 − ₹2,08,152', '₹4,248']),
    Quality: d('Our quality team checked the delivery on the day it arrived. In 20 kg they found black specks on the surface. A glossy part made from it would show the specks, so the report says: not fit for use, return to the supplier or replace it.',
      'Without the quality report the supplier can say that Stores only counted wrong. The report shows the real reason, so it goes with the letter.',
      ['Received', '980 kg + 20 kg', '1,000 kg'], ['Value of the 20 kg', '20 kg × ₹180 + 18% GST', '₹4,248']),
  },
  'PF-1': {
    Rate: d('We ordered 5,000 sheets at ₹68. On 9 December Polyfilm wrote an email that the rate is ₹72 from 1 December, and then billed at ₹72. Our order was never changed, so for us ₹68 is still the agreed rate.',
      'If the bill is paid as it is, ₹72 looks like an accepted rate, and the next bills will come at ₹72 too.',
      ['The bill', '5,000 sheets × ₹72 + 18% GST', '₹4,24,800'], ['By our order', '5,000 sheets × ₹68 + 18% GST', '₹4,01,200'], ['Nobody approved', '₹4,24,800 − ₹4,01,200', '₹23,600']),
    Approval: d('A new price counts only when Purchase accepts it. The agent looked in three places: the purchase mailbox, the price list and the contracts folder. It found the supplier’s email, but no answer from us and no new price anywhere.',
      'The supplier says resin got dearer. Purchase may want to accept that, but it is a decision for a person. Until then the agent pays the agreed part and keeps the rest open.',
      ['Paid now, at the order rate', '5,000 sheets × ₹68 + 18% GST', '₹4,01,200'], ['Open until Purchase decides', '5,000 sheets × ₹4 + 18% GST', '₹23,600']),
  },
  'IWC-1': {
    Rate: d('Our order says ₹480 per kg, the bill says ₹505. That looks like a mistake, but it is not. On 28 November the Purchase Head signed price revision PR-118: ₹505 from 1 December. The bill is dated 10 December, so the new rate is right. Only the order in the ERP was not updated.',
      'The bill would stay on hold although it is right, and the supplier would wait for the money. The next bill would stop for the same reason.',
      ['The bill', '120 kg × ₹505 + 18% GST', '₹71,508'], ['By the old order', '120 kg × ₹480 + 18% GST', '₹67,968'], ['Approved difference', '₹71,508 − ₹67,968', '₹3,540']),
  },
  'IWC-2': {
    'GSTIN on the bill': d('Our two plants are two companies, each with its own GST number. Plant 2 in Pune ordered the ink and received it. Inkwell made the bill out to the Bengaluru company and printed its GST number. Quantity and price are right, only the company is wrong.',
      'GST credit belongs to the company that is named on the bill and got the goods. Here these are two different companies, so the credit of ₹45,000 may be refused later.',
      ['Value of the ink', '500 kg × ₹500', '₹2,50,000'], ['GST credit at risk', '₹2,50,000 × 18%', '₹45,000']),
  },
  'CCS-01': {
    'Bill number': d('ChromeChem sent bill CCS/1 on 9 December. It was paid. On 18 December the same bill came again as CCS-01. For a computer these are two different numbers, so the ERP did not see a duplicate. The agent leaves out dashes, slashes and zeros before it compares.',
      'The ERP only stopped it because the goods receipt was already used. If somebody releases it by hand, we pay the same salt twice.'),
    'E-invoice number': d('Every e-invoice gets one long number from the government portal, and no two bills have the same one. The number on CCS-01 is the same as on CCS/1, which we already paid. So there was one sale and one delivery, not two.',
      'This is the strongest proof. Without it the supplier could say that it was a second delivery.'),
    Total: d('Both papers ask for the same 300 kg at the same price on the same order, PO-25. We received 300 kg once, on 10 December, and paid for it under voucher AP-15.',
      'If it is paid again, ₹1,06,200 leave the bank and somebody has to notice it and ask for it back.',
      ['CCS/1, already paid', '300 kg × ₹300 + 18% GST', '₹1,06,200'], ['CCS-01, the copy', '300 kg × ₹300 + 18% GST', '₹1,06,200']),
  },
  'MTW-1': {
    'Proof of work': d('This bill is for work on mould T-114, not for goods. So there is no goods receipt, and the ERP put it on hold. But the tool room signed a service acceptance on 1 December. That paper shows that the work was done and accepted.',
      'Nobody would look for this paper in the ERP. The bill would wait until the supplier calls.'),
    'Payment days': d('Our supplier record says 60 days and the supplier type is empty. The bill shows a micro enterprise and 30 days from acceptance. For micro and small suppliers the law allows 45 days at most, and only when it is agreed in writing. So 60 days can never be right here.',
      'Every bill from this supplier would be planned too late, and late payment to a micro enterprise costs interest.',
      ['In our record', '60 days − 30 days', '30 days too long']),
    'Pay by': d('The 30 days start on the day the work was accepted, 1 December. That makes 31 December the last day. Our record would have planned the payment for 30 January.',
      'There are 5 days left from today. If the bill stays on hold, it is late from 1 January, and interest starts.',
      ['Amount to pay', '₹1,20,000 + 18% GST', '₹1,41,600'], ['Days left', '31 December − 26 December', '5 days']),
  },
  'AR-3': {
    'GSTR-2B, November': d('We may take GST credit only for bills that the supplier has reported. The list of reported bills is called GSTR-2B. For November it has two bills from Arvind Resins, AR-1 and AR-2. AR-3 is dated 18 November and is missing. The goods and the price are fine.',
      'If we take the credit now, the tax office can ask for it back with interest. If we hold the payment instead, the supplier is late paid for goods we use. So the agent pays the bill and holds only the credit.',
      ['Value of the resin', '1,200 kg × ₹250', '₹3,00,000'], ['GST that has to wait', '₹3,00,000 × 18%', '₹54,000']),
  },
  'PO-28': {
    Rate: d('On 3 October Kaveri wrote that the bezel costs ₹51.50 from 1 October. They also asked us to update the order. Nobody did, so the order still says ₹54. The ERP compares each bill with the order, both said ₹54, and so every bill passed without a question.',
      'The order still has many pieces open. Until the rate is changed, each new bill is ₹2.50 a piece too high again.',
      ['Too much on each piece', '₹54.00 − ₹51.50', '₹2.50']),
    'Bills paid': d('The agent listed every bill on this order since 1 October. There are 14, all paid, all at ₹54. Together they are 40,000 pieces. No single bill looked wrong, which is why nobody saw it.',
      'The older these bills get, the harder it is to get the money back.',
      ['Overpaid, before GST', '40,000 pieces × ₹2.50', '₹1,00,000']),
    'Already returned': d('With the same email Kaveri sent credit note CN-0412 over ₹30,000 for the first lot. It is in our books. So we may not ask for the full ₹1,00,000, only for the rest.',
      'If we ask for the full amount, the supplier will rightly refuse the letter, and everything takes longer.',
      ['Still open', '₹1,00,000 − ₹30,000', '₹70,000'], ['With GST', '₹70,000 + 18% GST', '₹82,600']),
  },
  'Bill VA-4 Vikas Adhesives': {
    Quantity: d('Vikas billed 800 rolls. All 800 came on 24 December, but 40 were damaged on the way. Stores set them aside and wrote the reason on the receipt. We accepted 760.',
      'If the bill is paid in full, we pay ₹6,844 for rolls we cannot use.',
      ['The bill', '800 rolls × ₹145 + 18% GST', '₹1,36,880'], ['What we accepted', '760 rolls × ₹145 + 18% GST', '₹1,30,036'], ['Too much on the bill', '₹1,36,880 − ₹1,30,036', '₹6,844']),
  },

  'RCPT-1': {
    '5101 Line rejection': d('Apex rejected 100 chrome emblems from a lot of 4,000 because of blisters in the plating. On 12 November both sides looked at the parts together. Our own quality engineer signed the report and wrote: defect accepted.',
      'If we dispute this one too, Apex will trust our other disputes less. So the agent accepts what is fair.',
      ['Deducted, with GST', '₹20,000 + 18% GST', '₹23,600']),
    '5102 Shortage, 100 pieces': d('We billed 5,000 dashboard panels. Apex counted 4,700 in the first receipt and 200 more in the second. That makes 4,900. So 100 pieces are really missing, and this part of the deduction is right.',
      'Nothing more to win here. We book it, so the bill can be closed.',
      ['Received in all', '4,700 pieces + 200 pieces', '4,900 pieces'], ['Really missing', '5,000 pieces − 4,900 pieces', '100 pieces'], ['Fair deduction', '100 pieces × ₹100 + 18% GST', '₹11,800']),
    '5102 Shortage, 200 pieces': d('Apex took money for 300 missing panels. They looked only at their first receipt of 14 November. The second vehicle came on 22 November with 200 pieces, and their stores entered it late, on 9 December. The debit note still used the count of 5 December, so it does not know about these 200.',
      'Apex will not find this by itself, because on their side the debit note looks right. The money stays with them until somebody sends them their own receipt.',
      ['What Apex took', '300 pieces × ₹100 + 18% GST', '₹35,400'], ['Really missing', '100 pieces × ₹100 + 18% GST', '₹11,800'], ['They have to pay back', '₹35,400 − ₹11,800', '₹23,600']),
    '5103 Quality claim': d('Apex took ₹11,800 for sorting work, claim QC-CLM-0877. The agent searched the older payments for the same claim number and found it in their October payment advice, under another debit note, DN-AM-4961. Same claim, same amount, taken twice.',
      'The two debit notes have different numbers, so nobody sees it by looking at one payment alone.',
      ['October payment, DN-AM-4961', '₹11,800', '₹11,800'], ['This payment, DN-AM-5103', '₹11,800', '₹11,800'], ['Taken in all', '₹11,800 + ₹11,800', '₹23,600'], ['One of them has to come back', '₹23,600 − ₹11,800', '₹11,800']),
    '5104 Price cut': d('We agreed with Apex on a lower price for the cluster overlay, ₹96 and not ₹100. Their paper PA-118 says it counts for goods sent from 1 November, and that no earlier date was agreed. The goods on invoice 4390 left our plant on 24 October. So the old price of ₹100 is right for them.',
      'If we let this pass, Apex can use the new price for other old deliveries too.',
      ['Difference on each piece', '₹100 − ₹96', '₹4'], ['What Apex took', '10,000 pieces × ₹4 + 18% GST', '₹47,200']),
    '5105 Raw material price': d('Apex says raw material got cheaper, from ₹182 to ₹164 per kg, and takes ₹2 for each body decal. Their paper does not show how ₹18 less per kg becomes ₹2 per piece. It says “formula not shown” and “annexure not attached”. It may be right, but nobody can check it.',
      'If we accept it without the working, they can use the same ₹2 again next quarter. If we dispute it without knowing, we may be wrong. So the agent asks first.',
      ['Material got cheaper by', '₹182 − ₹164', '₹18 per kg'], ['What Apex took', '30,000 pieces × ₹2 + 18% GST', '₹70,800']),
    '5106 Bins not returned': d('The parts travel in bins that have to go back empty. Apex says that 36 bins never came back and takes ₹500 for each. But return slip RC-2231 shows all 36 bins, received and stamped on 12 November by their Plant 2. The debit note came from Plant 1, and Plant 1 looked only at its own list.',
      'Plant 1 will never find these bins on its own list. Only the slip of Plant 2 can close this.',
      ['What Apex took', '36 bins × ₹500', '₹18,000'], ['Bins really missing', '36 bins − 36 bins', '0 bins']),
    '5107 Warranty': d('Apex takes ₹35,000 for seven chrome emblems that lost their colour at the dealer. A warranty claim needs a report that shows why the part failed. It can be our plating, but also a wrong cleaner at the dealer. On their paper it says: failure analysis not attached.',
      'If we accept it without a report, we also accept that the plating is our fault, and more claims can follow. If we refuse it, we may be wrong. So the agent asks for the report.',
      ['What Apex took', '7 claims × ₹5,000', '₹35,000']),
    TDS: d('A large buyer has to keep back 0.1% of the value of the goods and pay it to the tax office in our name. So this is not a loss and not a dispute. We use it when we pay our own income tax.',
      'If nobody books it as a tax credit, the ₹10,000 stay open on Apex’s account and look like money they owe us.',
      ['Value without GST', '₹1,18,00,000 ÷ 1.18', '₹1,00,00,000'], ['TDS', '₹1,00,00,000 × 0.1%', '₹10,000']),
    'Price increase we never billed': d('This is not a deduction. The agent found it while it read Apex’s papers. On 12 October Apex approved a higher price for the side panel emblem, ₹64.50 and not ₹62.00, counting back from 1 September. They asked us to send an extra invoice. We never did, and all three invoices since then have the old price.',
      'Apex will not remind us. Until we send the extra invoice, this money is simply lost, and each new invoice at ₹62.00 adds to it.',
      ['Pieces since 1 September', '3 invoices × 19,200 pieces', '57,600 pieces'], ['Missing on each piece', '₹64.50 − ₹62.00', '₹2.50'], ['Not billed yet', '57,600 pieces × ₹2.50 + 18% GST', '₹1,69,920']),
  },

  'Pinnacle Mouldtech Pvt Ltd': {
    'INV-203': d('Pinnacle delivered 10,000 panels on 13 November and we accepted them. On the bill they wrote order PO-4410, which is for a tool. The panels came on PO-4401. So the ERP found no receipt for this bill and put it on hold, with no person in charge. That is why our own ledger does not show it.',
      'Pinnacle is a small enterprise. The 45 days end on 28 December, in 2 days. After that we owe interest, and the cost counts for tax only when it is paid.',
      ['The bill', '10,000 pieces × ₹20 + 18% GST', '₹2,36,000'], ['Days left', '28 December − 26 December', '2 days']),
    'INV-202-R': d('Their statement has INV-202 and one line below INV-202-R, with the same date and the same amount. We received 5,000 housings once and there is only one e-invoice. We already paid it on 15 December. The second line is a copy.',
      'If somebody pays by their statement, we pay the same housings twice.',
      ['The one real bill', '5,000 pieces × ₹20 + 18% GST', '₹1,18,000']),
    'Three payments': d('Our bank shows three payments to Pinnacle that their statement does not have. One is from September and makes their opening balance too high. One is an advance for a tool. The last one we sent on 15 December in the evening. It reached them the next morning, one day after their statement closed.',
      'Until they book them, they will keep asking for money that they already have.',
      ['Missing on their side', '₹20,000 + ₹50,000 + ₹1,17,900', '₹1,87,900']),
    'CLM-017 rate increase': d('On 2 December Pinnacle asked for ₹22 a piece from October, because resin got dearer. Purchase answered on 3 December: under review, please do not bill any difference until the order is changed. They billed it anyway on 5 December. The order still says ₹20.',
      'If we pay it once, the higher rate counts as accepted for all later bills.',
      ['What they claim', '5,000 pieces × ₹2 + 18% GST', '₹11,800']),
    'TDS on INV-201': d('When we booked INV-201 we kept back 0.1% as tax and paid it to the tax office in their name. They booked the tax for INV-202 and INV-204, but forgot it for INV-201.',
      'A small amount, but the two balances never agree until they book it.',
      ['Value of INV-201', '25,000 pieces × ₹20', '₹5,00,000'], ['Tax kept back', '₹5,00,000 × 0.1%', '₹500']),
    'Credit note CN-009': d('We sent back 1,500 bad pieces from INV-201 and took ₹35,400 off our payment of 28 November. Pinnacle sent a credit note for it, but to the mailbox of Plant 2. Accounts never saw it. So our ledger still shows ₹35,400 as if we owed it.',
      'Somebody who trusts our ledger pays ₹35,400 for goods that we sent back.',
      ['Goods sent back', '1,500 pieces × ₹20 + 18% GST', '₹35,400'], ['Our payment of 28 November', '₹5,90,000 − ₹500 − ₹35,400', '₹5,54,100']),
    'INV-204 GST': d('We paid INV-204 on 10 December. But the bill is not on the November list of bills that suppliers reported, GSTR-2B. Until Pinnacle reports it, we may not use the GST we paid them.',
      'We paid ₹27,000 of GST and cannot use it. The supplier has the money and no reason to hurry. A reminder is needed.',
      ['Value of INV-204', '7,500 pieces × ₹20', '₹1,50,000'], ['GST credit that waits', '₹1,50,000 × 18%', '₹27,000']),
  },

  'PO-2': {
    Rate: d('On 18 November the supplier offered ₹12.20 for the emblem substrate, from 1 December. Two days later our buyer wrote back: accepted, we will update our price records. That did not happen. The price list still says ₹12.80, and this new order took its rate from there.',
      'The order goes out at the old rate, the bill comes at the old rate, both agree, and nobody sees it any more.',
      ['Too much on each piece', '₹12.80 − ₹12.20', '₹0.60'], ['On this order', '40,000 pieces × ₹0.60', '₹24,000']),
    'Volume condition': d('The lower price has a condition: more than 30,000 pieces a month. The agent checked it before it used the price. This order alone is 40,000 pieces, so the condition is met.',
      'If a later order is smaller, the price of ₹12.80 can come back. That is worth a look each month.',
      ['Above the limit by', '40,000 pieces − 30,000 pieces', '10,000 pieces']),
    'Paid since 1 Dec': d('When the agent saw that the new price was never entered, it also checked the bills of December. Three bills were paid at ₹12.80, although ₹12.20 was agreed: 12,000, 15,000 and 8,000 pieces.',
      'These bills are closed in the ERP. Nobody opens them again, so the money only comes back if we ask.',
      ['Pieces', '12,000 pieces + 15,000 pieces + 8,000 pieces', '35,000 pieces'], ['Overpaid', '35,000 pieces × ₹0.60', '₹21,000'], ['With GST', '₹21,000 + 18% GST', '₹24,780']),
  },
  'PO-3': {
    Rate: d('The rate for this aluminium sheet is not fixed. The contract with Vardhman sets it new on the 1st of each month: the aluminium price of the month before, plus ₹45 for making the sheet. An order in November used the October price of ₹245, so ₹290 was right then. In November aluminium fell to ₹230. An order in December must use that price. The buyer copied the November order PO-61 with its old rate.',
      'The supplier will bill what the order says. The bill and the order then agree at ₹290, so no later check would find it.',
      ['Rate in November', '₹245 + ₹45', '₹290'], ['Rate in December', '₹230 + ₹45', '₹275'], ['Too much on each kg', '₹290 − ₹275', '₹15'], ['On this order', '8,000 kg × ₹15', '₹1,20,000']),
    'Open order PO-62': d('After the agent found the old rate on PO-3, it looked at the other orders with this supplier. PO-62 was placed on 1 December and was also copied from the November order. The same contract counts for it, so its rate has to be ₹275 too.',
      'This order is already with the supplier. It has to be changed before the goods are billed, later we have to ask for a credit note.',
      ['On PO-62', '3,000 kg × ₹15', '₹45,000'], ['Both orders together', '₹1,20,000 + ₹45,000', '₹1,65,000']),
  },
  'PO-4': {
    Quantity: d('The buyer ordered 10,000 kg of ABS resin. The number comes from an Excel sheet of 2 December. The ERP made a new plan on 24 December with today’s stock, today’s customer schedule and all open orders. That plan needs only 6,000 kg.',
      'The other 4,000 kg are not lost, but ₹6,20,000 sit in the store and not in the bank until somebody needs them.',
      ['Needed in January, with safety stock', '18,000 kg + 3,000 kg', '21,000 kg'], ['In stock and on the way', '7,000 kg + 5,000 kg + 3,000 kg', '15,000 kg'], ['To order', '21,000 kg − 15,000 kg', '6,000 kg'], ['Ordered too much', '10,000 kg − 6,000 kg', '4,000 kg'], ['Worth', '4,000 kg × ₹155', '₹6,20,000']),
    'January need': d('The sheet says January needs 22,000 kg. On 15 December the customer cut the schedule. Since then it is 18,000 kg. The sheet was saved on 2 December, so it cannot know this.',
      'Other orders may come from the same old sheet. The agent asks Planning to confirm the new number before the order is changed.',
      ['Less in January', '22,000 kg − 18,000 kg', '4,000 kg']),
    'Coming in': d('The sheet counts one open order, PO-63 with 5,000 kg. On 8 December a second one was placed, PO-64 with 3,000 kg. It arrives on 4 January. The sheet is older than this order, so it is missing there.',
      'If it is not counted, we buy the same 3,000 kg a second time.',
      ['On the way', '5,000 kg + 3,000 kg', '8,000 kg']),
  },
  'PO-5': {
    'Payment days': d('Our supplier record says that Om Sai Cartons is paid after 60 days, and this order took it over. The supply agreement we signed on 1 July says 30 days from the day we accept the goods.',
      'We would pay each bill about a month late. The agreement gives the supplier interest for that, by the law for small enterprises.',
      ['Too long by', '60 days − 30 days', '30 days']),
    'Supplier type': d('The supplier has a government certificate, Udyam, which says: small enterprise. For micro and small suppliers the law allows 45 days at most, even if both sides agree on more. So 60 days would be wrong here even without the agreement.',
      'The type in our record is right. Only the payment days next to it do not fit.',
      ['Above the legal limit by', '60 days − 45 days', '15 days']),
  },
  'PO-6': {
    Rate: d('This order for 50,000 metres of protective film goes to Flexi Films at ₹7.80. There is no price list for it. But the group signed a contract for the same film with Surya Films at ₹7.20, for all plants, until 30 September 2027.',
      'The order is not wrong, only dearer. There can be a good reason for Flexi that is not on paper, so a person decides.',
      ['Flexi Films', '50,000 m × ₹7.80', '₹3,90,000'], ['Surya Films, by contract', '50,000 m × ₹7.20', '₹3,60,000'], ['Difference', '₹3,90,000 − ₹3,60,000', '₹30,000']),
    'Quality approval': d('A cheaper film helps only if Quality allows it. The contract has a list of approved sources for this film. Both are on it: Surya Films with approval PPAP-2291 and Flexi Films with PPAP-1876.',
      'Nothing is open here. The change of supplier needs no new test.'),
    Delivery: d('The plan needs the film by 8 January. Surya Films needs 7 days. If the order goes out today, 26 December, the film is here on 2 January.',
      'There are 6 days to spare. After 1 January an order with Surya would come too late.',
      ['Days to spare', '8 January − 2 January', '6 days']),
  },
  'PO-7': {
    'Purchases this year': d('The agent added up what we bought from Bondtech this financial year. With this order we pass ₹1 crore. That matters, because a rebate in the contract starts at this amount.',
      'Without this order we would be ₹2,50,000 short of it. The amount counts without GST.',
      ['The year with this order', '₹97,50,000 + ₹5,00,000', '₹1,02,50,000'], ['Above ₹1 crore by', '₹1,02,50,000 − ₹1,00,00,000', '₹2,50,000']),
    Rebate: d('We signed an addendum with Bondtech in April. If we buy for more than ₹1 crore in the year, they give back 2% on all purchases of the year, not only on the part above. In the ERP the rebate is marked: not set up. So at the end of the year nobody would ask for it.',
      'The supplier has to send the credit note within 30 days of the year end. If nobody reminds them, the money is gone. It is expected, not earned yet: returns can still lower the total.',
      ['Rebate on the whole year', '₹1,02,50,000 × 2%', '₹2,05,000']),
  },
  'PO-8': {
    'This order': d('This order is for the insert kit of a new badge mould, ₹9,60,000. Alone it is under the limit of ₹10,00,000, so the Purchase head could approve it. The agent saw the requisition number PR-5521 on it and found the same number on another order.',
      'Looked at alone, this order passes every check.',
      ['Under the limit by', '₹10,00,000 − ₹9,60,000', '₹40,000']),
    'PO-65': d('PO-65 is for the body of the same mould, ₹9,40,000. It was approved on 4 December. It has the same quotation, QT-AT-0915, and the same requisition, PR-5521.',
      'Whoever approved it probably did not know that a second order would follow.',
      ['Under the limit by', '₹10,00,000 − ₹9,40,000', '₹60,000']),
    Together: d('A mould body without its inserts cannot make a part. The quotation itself says “one requirement” and gives one total. The approval limit counts for each requirement, not for each order. So the two orders have to be looked at as one, and that needs the CFO.',
      'An auditor would call this a split order. There may be a good reason, so the agent does not blame anybody. It only sends it to the person who may decide.',
      ['One mould', '₹9,40,000 + ₹9,60,000', '₹19,00,000'], ['Above the limit by', '₹19,00,000 − ₹10,00,000', '₹9,00,000']),
  },
  'PO-9': {
    Need: d('Production needs 20,000 sheets of this film on 28 December. With this supplier we have a schedule with fixed deliveries. Delivery R-15 brings exactly 20,000 sheets today, 26 December, and it is confirmed for the same production order.',
      'The plan has nothing more to order for this film.',
      ['Still missing', '20,000 sheets − 20,000 sheets', '0 sheets']),
    'This order': d('This order was not made from the plan. The note on it says: raised from an Excel list. The list did not know the schedule with the supplier, so the same 20,000 sheets were ordered once more.',
      'The film would come twice. It is made for one part, so the second lot would sit in the store.',
      ['Value of the order', '20,000 sheets × ₹12', '₹2,40,000']),
  },
};

const num = (s: string) => Number(s.replace(/[₹,]/g, '').match(/\d+(?:\.\d+)?/)?.[0] ?? NaN), unit = (s: string) => s.match(/\d\s+([a-z]+)/)?.[1] ?? 'pieces';
const show = (x: number) => x.toLocaleString('en-IN', { maximumFractionDigits: 2 }), rs = (x: number) => `₹${show(Math.round(x))}`;

/** Lines that were checked with fixed rules. Every number comes from the line itself. */
function byRule(item: ItemDetail, l: Line): Detail | undefined {
  const lines = item.finding!.lines, a = num(l.record), b = num(l.found), rate = num(lines.find((x) => x.what === 'Rate')?.found ?? ''), qty = num(lines.find((x) => x.what === 'Quantity')?.found ?? ''), gst = num(lines.find((x) => x.what === 'GST')?.record ?? ''), po = String(item.record.po ?? 'the order'), name = item.party;
  const bill = item.job === 'bills', u = unit(l.found || l.record), with_ = Number.isFinite(gst) ? ` + ${gst}% GST` : '', f = 1 + (Number.isFinite(gst) ? gst : 0) / 100;
  if (bill && l.what === 'Quantity' && l.result === 'Differs' && a === 0) return d(`${name} sent a bill for ${show(b)} ${u} on order ${po}. In the ERP there is no goods receipt for this order. There are two possible reasons: the goods are here and nobody entered them, or they never arrived. Only Stores can say which one it is.`,
    'If we pay now, we may pay for goods we never got. If we only wait, the bill gets late although the goods may be here. So the agent asked Stores at once, and nobody has to remember it.', ['The bill', `${show(b)} ${u} × ₹${show(rate)}${with_}`, rs(b * rate * f)]);
  if (bill && l.what === 'Quantity' && l.result === 'Differs') return d(`${name} billed ${show(b)} ${u}. Stores entered ${show(a)} ${u} for order ${po}, that is ${show(b - a)} less. Rate and GST are right. It can be a counting mistake or a real shortage. The papers alone do not show which one, so the agent does not guess and asked Stores to count again.`,
    `If we pay in full, we may pay ${rs((b - a) * rate * f)} for goods that are not here. If we cut the bill without counting, we may be wrong and annoy the supplier.`,
    ['Missing', `${show(b)} ${u} − ${show(a)} ${u}`, `${show(b - a)} ${u}`], ['Worth', `${show(b - a)} ${u} × ₹${show(rate)}${with_}`, rs((b - a) * rate * f)]);
  if (bill && l.what === 'GST' && l.result === 'Differs') return d(`${name} billed ${b}% GST. Our order ${po} says ${a}%. Quantity and rate are right, so only the tax is wrong. A wrong tax rate cannot be fixed by paying less. The supplier has to send a corrected bill.`,
    'If we pay it, we pay too much tax and the tax office can refuse the extra part as credit. If the bill just stays on hold, the supplier never learns why.',
    ['Value of the goods', `${show(qty)} ${unit(lines.find((x) => x.what === 'Quantity')?.found ?? '')} × ₹${show(rate)}`, rs(qty * rate)], ['GST on the bill', `${rs(qty * rate)} × ${b}%`, rs(qty * rate * b / 100)], ['GST by the order', `${rs(qty * rate)} × ${a}%`, rs(qty * rate * a / 100)], ['Too much', `${rs(qty * rate * b / 100)} − ${rs(qty * rate * a / 100)}`, rs(qty * rate * (b - a) / 100)]);
  if (l.result === 'Within your limit') return d(`The bill says ${show(b)} ${u}, our receipt says ${show(a)} ${u}. Such small differences come from two different scales. Your company set a limit for this on the AI control page, and ${show(b - a)} ${u} is inside it.`,
    'Nobody has to look at it. Above the limit the agent would have asked Stores.', ['Difference', `${show(b)} ${u} − ${show(a)} ${u}`, `${show(b - a)} ${u}`]);
  if (l.result === 'TDS only') return d(`${name} owed us ${l.record} and paid ${l.found}. The difference is exactly 0.1% of the value without GST. That is the tax a large buyer keeps back and pays to the tax office in our name. So the customer paid in full.`,
    'If it is not booked as a tax credit, it stays open on the customer’s account and looks like unpaid money.', ['Not received', `${l.record} − ${l.found}`, rs(a - b)], ['Value without GST', `${l.record} ÷ 1.18`, rs(a / 1.18)], ['TDS', `${rs(a / 1.18)} × 0.1%`, rs(a / 1180)]);
  if (l.result === 'Timing') return d(`${name} says we owe ${l.found}. Our ledger says ${l.record}. The agent looked at the bank and found our payment of the same amount on the next day. It crossed their statement on the way, so nobody made a mistake.`,
    'If somebody pays by their statement, the same amount goes out twice.', ['Difference', `${l.found} − ${l.record}`, rs(b - a)]);
  if (l.what === 'Emails and contracts') return d(`Before an order goes out, the agent also searches the emails and contracts with ${name}. It looks for a newer price, other payment days or a better contract. It found nothing newer than the price list.`, 'Nothing to do. A newer price in an email would have stopped this order.');
  if (l.what === 'Payment') return d(`${name} had to pay ${l.record} and paid ${l.found}. The agent compared the payment with the open invoices. Nothing was deducted.`, 'Nothing to do. The receipt is matched to the bills.');
  if (l.what === 'Balance') return d(`${name} sent its statement of account. Their closing balance is ${l.found}, our own ledger says ${l.record}. Both are the same to the rupee, so no bill and no payment is missing on either side.`, 'Nothing to do. The balance can be confirmed.');
  if (/^(Agrees|Fine)/.test(l.result)) {
    const left = item.job === 'orders' ? { Rate: 'Our price list or contract says', Quantity: 'The plan needs' }[l.what] : { Rate: 'Our order says', Quantity: 'Stores accepted', GST: 'Our order says' }[l.what], right = item.job === 'orders' ? 'this order says' : 'the bill says', cut = (s: string) => s.replace(/ (accepted|billed|ordered|in the plan)$/, '');
    if (left) return d(`${left} ${cut(l.record)}, ${right} ${cut(l.found)}. The agent took each number from its own paper and compared them, so one paper is checked by the other.`, `Nothing to do for this line.${lines.some((x) => x.result !== l.result) ? ' The other lines of this item need a look.' : ''}`);
    return d(`Our papers say ${l.record}, the other side says ${l.found}. The agent took each number from its own paper and compared them. They agree.`, 'Nothing to do for this line.');
  }
  return undefined;
}

export const detailOf = (item: ItemDetail, key: string, l: Line): Detail | undefined => (item.by === 'practice' ? DETAILS[key]?.[l.what] : undefined) ?? byRule(item, l);
