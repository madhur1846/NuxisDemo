// The AI Purchase Executive is a team of five agents. Each one owns a whole job of a purchase department from start to end,
// with its own cases and its own rights, and gives a case to another agent when that one's job begins.
export type Role = 'Shortage agent' | 'Follow-up agent' | 'Ordering agent' | 'Order check agent' | 'Rejected goods agent';
/** Everything that changes something or reaches somebody. The server refuses it to every other agent. */
export type Right = 'ask inside' | 'write to suppliers' | 'move stock' | 'book vehicle' | 'change dates' | 'change plan' | 'place orders' | 'hold payment';
export interface Member { role: Role; key: string; icon: string; /** The question it answers. */ asks: string; goal: string; does: string[]; rights: Right[]; may: string[]; never: string[] }
export const TEAM: Member[] = [
  { role: 'Shortage agent', key: 'shortage', icon: 'live', asks: 'Will a line stop?', goal: 'No production line stops because material is missing.',
    does: ['Counts for every material and day what the plan needs and what can really be used', 'Finds the day a line would stop, also when the ERP shows no problem', 'Asks Quality, Stores and Planning inside the company', 'Compares every way out and every mix: quality lot, stock elsewhere, second supplier, own vehicle, other production day', 'Makes the lowest-cost plan it finds that harms no other line, and makes a new one when something changes'],
    rights: ['ask inside', 'move stock', 'change plan'], may: ['Bring stock from another plant, within the limit', 'Change production days, after Planning and you agree'], never: ['Place an order', 'Write to a supplier'] },
  { role: 'Follow-up agent', key: 'followup', icon: 'phone', asks: 'Will the goods come?', goal: 'Every open order arrives when the plant needs it.',
    does: ['Goes through all open orders and finds the ones nobody has confirmed', 'Asks by WhatsApp or email, reminds, then calls, in Hindi or English', 'Reads the answer: how much, which day, what is missing', 'Knows from the last deliveries how late each supplier usually is', 'Follows the goods until they are on the line and raises the alarm when they are late'],
    rights: ['ask inside', 'write to suppliers', 'book vehicle', 'change dates'], may: ['Write to and call suppliers', 'Put the promised day into the ERP', 'Send our own vehicle, within the limit or after your yes'], never: ['Place an order', 'Promise a price or a payment'] },
  { role: 'Ordering agent', key: 'ordering', icon: 'orders', asks: 'What must we order?', goal: 'Not too late, not too early, not too much.',
    does: ['Works out every day what has to be ordered', 'Counts lead time, usual delay, checking time and safety stock', 'Rounds to the smallest order and the packs of the supplier', 'Moves orders to a later day when they would only lie in the store', 'Asks for your yes, places the orders and gets them confirmed'],
    rights: ['place orders', 'change dates'], may: ['Place an order after your yes', 'Move an order to a later day after your yes'], never: ['Order without your yes', 'Order what the Order check agent has not checked', 'Pay anybody'] },
  { role: 'Order check agent', key: 'check', icon: 'search', asks: 'Is this order right?', goal: 'No wrong order leaves the company.',
    does: ['Adds up every rescue plan again, day by day, with its own count', 'Looks if another line would lose its material', 'Checks the supplier: approved by the customer or not', 'Checks price against the contract, smallest order, packs and dates', 'Sends a wrong plan back, or tells you what is wrong before you say yes'],
    rights: [], may: ['Stop a plan or an order that is wrong'], never: ['Change a plan itself', 'Place an order'] },
  { role: 'Rejected goods agent', key: 'rejected', icon: 'back2', asks: 'Who pays for rejects?', goal: 'We pay only for goods we can use.',
    does: ['Goes through all deliveries for goods that Quality rejected', 'Finds the ones nobody has claimed yet', 'Works out the amount and how often this supplier sends bad goods', 'Asks for new goods, and for the cause in writing when it happens often', 'Tells Accounts to hold the amount until the new goods are here'],
    rights: ['write to suppliers', 'hold payment'], may: ['Write a claim to the supplier', 'Ask Accounts to hold the amount'], never: ['Pay or deduct anything itself', 'Place an order'] },
];
export interface Hand { from: string; to: string; what: string; work: string; title: string; day: string; at: string }
export interface Check { text: string; detail: string; ok: boolean }
/** What an agent is doing at this moment, from its own last step. */
export interface Now { role: Role; state: 'works' | 'waits' | 'rests'; text: string; work: string; title: string; /** Its cases of today, and how many are still open. */ cases: number; open: number; done: number }
