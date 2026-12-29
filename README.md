# Nuxis Demo with the AI Purchase Executive

Four AI agents and one AI employee that do back-office work by themselves on sample data. Everything runs on this computer.

| Agent | What it does |
|---|---|
| Supplier bills | Clears bills the ERP put on hold, and finds old prices on paid bills |
| Customer payments | Explains why a customer paid less, and prepares the reply with proof |
| Supplier statements | Explains the difference between a supplier's statement and the ledger |
| Order checks | Checks a purchase order against emails, contracts and the plan before approval |

## AI employee: AI Purchase Executive

Open the drop-down at the top and choose it under "AI employees". It has one goal: no production line stops because material is missing. The sample company is Northstar Components (made up, like all its suppliers).

**The demo, in five minutes.** The grey bar at the bottom is the demo control. It is not part of the product: it lets in what comes from outside by itself in real work.

1. Work list: every case, whom it waits for, and the next step. Open "Foam tape 0.8 mm".
2. "Run simulation": the email of Meridian Tapes arrives. A short message says what the problem is, and its row in the work list is marked. The agents do not begin by themselves: open Live agent and press "Start the agent". They count again and ask two other suppliers.
3. The case shows what changed, the count for every day, the offers and the plan: 2,100 m from Eastgate Adhesives, Rs 37,800, which is Rs 6,300 more than usual. Approve it, or write a better plan.
4. "Run simulation" again for each step: the ERP entry, the acceptance of the supplier, the days, the goods, the quality test. Only the last one closes the case.
5. "Something else" brings trouble: an unclear reply, the same email twice, a late supplier, half a delivery, goods on hold in quality.

A case always opens as it stands now. "Play it again" shows it step by step and changes nothing. "Reset the demo" is in the menu at the top right.

- It works out the need of every part from the production plan, stock that is really usable, open orders and how late each supplier usually is.
- It asks suppliers, reads their answers (Hindi, Hinglish, English), compares every way out and proposes the lowest-cost plan it finds that keeps the line running. Only a clear promise counts: a refusal, a "maybe", a day that does not exist or an amount without a day is asked again and is in no calculation. A missing data file stops the agents, it is never read as zero.
- New purchase orders and changes of the production plan need a person. A plan that leaves pieces missing goes to the CFO.

The calculation is normal code, not AI. In Demo, replies are read by fixed rules. With Qwen or Claude chosen, only what you type yourself is read by the model; this part is not tested yet.

Change a file in `data/purchase/` and reset the demo: the answers change. An older sample with two plants is in `tests/fixtures/two-plants/`.

**Live agent** (second in the menu) tells the whole job as one flow, about a minute and a half: the customers' orders, the email of the supplier, the line that would stop, the other suppliers, the plan, the check, your yes, the order, the goods on the line. Right: what the AI Purchase Executive gives to which agent, and what came out. Left: what that agent does at this moment. A click on a part shows its steps, a click on a step shows exactly what was done. The agents go on meanwhile, and the decision opens by itself when they need a yes. "Back to live" returns to what they do now, "Pause" stops them. While the flow runs, emails, the ERP and the next days come by themselves; they are simulated. "Start from the beginning" resets the purchase cases. **Ask AI** at the top answers questions about the case, for example "What if nobody can help?". The answers come from the case itself and are free; with Qwen or Claude chosen at the top, the model answers. The flow waits while the panel is open and goes on when it is closed. A link in an answer opens that part on the left. Ask AI changes nothing.

**Audit log** (last in the menu) has a line for every step of an agent and everything a person did. A click on a line shows on the left the exact email, count or order, what it was based on, what it changed, why it was allowed, and the seal of the line. What was let in through the Demo control has its own tab.

The page of an agent shows only what it did. A click on a line shows that step.

**The team:** four agents, each with a whole job, its own page and its own rights. Shortage agent (will a line stop, and the way out), Follow-up agent (all open orders, suppliers, goods on the way), Ordering agent (what to order today, and adds up every plan and every order line again with its own count before it asks for a yes), Rejected goods agent (claims, replacement, payment on hold). The rights are in `shared/team.ts`; the server refuses a step to an agent that has no right to it.

**Your own plan:** next to the decision there is a box "Do you have a better plan?".
- With an API key, Claude reads any sentence in Hindi, Hinglish or English, also with typing mistakes, for example "we can deliver 4 days later, but no extra cost". It lets the software try plans (at most 6) and shows the one that fits. When it is not possible, it shows the closest one and says so. All sums are done by normal code, and an amount Claude made up is not shown. Nothing is asked before you press "Ask Claude".
- The buttons below it (the customer can wait, extra cost, new order from) do the same without AI, without internet and for free.
- Without a key only simple sentences are read, for example "Eastgate se 2600 m lo".
- When a customer gets goods later, the agent lists which goods, the old and the new day. Planning is asked, and the CFO has to say yes. The agent does not know if the customer accepts it. Nothing happens before the yes.

**Simulated:** suppliers, colleagues, WhatsApp, phone calls, email and the ERP. Nothing leaves this computer. Orders are written to `outbox/purchase/`.

## AI employee: AI Sales Executive

Choose **AI Sales Executive** in the drop-down at the top. It turns an enquiry into a checked quotation and follows it up. The company (Northstar Castors), its customers, prices, emails and dates are samples. No email leaves this computer.

1. **Live agent**: press **Start the agent**. It reads an enquiry for 100 castors, finds 10 missing details and writes the questions. After your yes you play the customer: send the normal answer, or change it ("A vehicle pulls it", "It is 120 °C there", "They forget the weight").
2. It works out the load on one castor, shows why each castor fits or not, and makes the quotation with discount, freight and GST. For an unsafe use it makes no quotation and asks the engineer.
3. Change the quotation in the fields or with **Tell the agent** ("8% discount and free freight"). Above 5% discount the sales manager decides.
4. After the quotation is sent, three reminders are planned. Go to the next reminder day, or answer as the customer: too late, price high, an order with another rate, later.

**New enquiry** on the work list takes your own text. **Follow-ups** shows the next step of every open quotation. **Old quotations** finds the ones worth a message. In Demo mode emails are read with fixed rules. With Claude or Qwen chosen, the AI reads them, and a detail counts only when its words are really in the email. Prices, sums and GST are always worked out by the program.

The sample data is in `data/sales`. Change it there and press **Reset the demo**.

## Start

1. Double-click `start.command`. The first start installs what is needed and takes about a minute. If the Mac blocks it, right-click the file and choose Open.
2. The browser opens http://localhost:4001. If it does not, open that address yourself.
3. To stop, press Control + C in the Terminal window.

From a terminal: `npm start`. It needs Node.js 22.13 or newer.

## Add the API key

Open the file `.env` in this folder and paste the key after `ANTHROPIC_API_KEY=`. Save it and start again. Finder hides files that start with a dot: press Command + Shift + . to show them.

## Demo, Qwen or Claude

The button in the top bar chooses who does the reading. It counts for the next items and questions, not for finished ones.

| Choice | Needs | Use it for |
|---|---|---|
| **Demo** | Nothing | The normal start. The same tools read the same files, but the conclusions of the harder cases were written before. |
| **Qwen** | Nothing | Testing. A small model on this computer. It makes more mistakes than Claude, so check the amounts. |
| **Claude** | API key | The demo. The app asks before it switches. |

While Qwen is chosen, nothing is sent to Claude. After each start and each reset the app is back on Demo.

Claude uses the credit of your API key, also for single buttons such as "Check live with Claude" in Demo. It stops at a limit (`AI_SPEND_LIMIT` in `.env`). When the limit is reached, the AI control page shows a field to raise it. The Claude Console shows what was used.

`npm run check-agent` compares six main cases with the known answers (with Claude). One case: `npm run check-agent -- PO-2`. With Qwen: `npm run check-agent -- --qwen`.

Claude receives the bill pictures and records of a case. The default model is claude-sonnet-5-6. You can switch to claude-opus-5-6 in `.env`; it costs twice as much per token and requires that Anthropic keeps requests for 30 days. If a safety check declines a request, the API retries it on another Claude model.

### Qwen

Qwen needs a Mac with Apple silicon, a Python with `mlx-vlm` 0.7.6 or newer, and the model already downloaded. Put the path of that Python in `.env` as `QWEN_PYTHON=`. The app starts the model when you choose Qwen and stops it when you choose something else. If it does not start, the reason is in `storage/qwen.log`.

## How it works

1. **Data in.** The agent looks in `data/` every few seconds. It is the only place it reads. See `data/README.md`.
2. **Fixed rules first** (`server/rules.ts`, `server/worker.ts`). A bill that agrees with order and receipt needs no AI.
3. **Claude for the rest** (`server/agent/`). It looks up records, opens papers, does sums with a calculator tool, and hands over a result. Amounts that cannot be traced to a record are sent back.
4. **Permissions decide** (`server/permissions.ts`). The agent does what it may do alone. The rest goes to the right person.
5. **Work out.** Approved messages are saved in `outbox/messages`, record changes in `outbox/erp_changes.csv`. Nothing is sent or paid. Each step goes into the audit log.

Replies from Stores are simulated (`data/simulated_replies.json`).

## Using the screen

- **Top bar:** choose one agent. Every page then shows only that agent's work. **Plants** are on the left.
- **Overview:** one line for each supplier or customer: how far the agent is with each (Progress), what it found, and what is pending. Click a name to see its items.
- **Person menu, top right:** "Approval required" shows only what this person decides.
- **Live agent:** the work in stages that fit each agent, such as Extracting the bill, Matching with order and receipt, Finding the reason, Calculating the amount, Deciding. Each stage shows what it found. Click it to see its steps and the system each step reads. Sample files stand in for Dynamics 365, Tally, the bank, the GST portal and email.
- **What the agent checked** (on an item): the boxes on top show how much is wrong, open or fine; click one to see only those lines. A click on a line, or on a red or gold place on the paper, opens the page of that line: what is wrong, what we have to prove, only its own proof, and only its own step. The step can be approved there alone. The item closes when the last step is decided.
- **GST IMS** (Supplier bills only): what the tax team should answer on the GST portal for each bill on hold, Accept, Reject or Keep pending, and why. It is a suggestion. The agent only writes a list (`outbox/ims_list.csv`); it never logs in to the portal.
- **Ask AI:** answers from the records are free. Harder questions need Qwen or Claude.
- **Tell the agent** (beside every Approve button, for a whole item or for one step): write what it should do. It shows what it understood and what it will do. Nothing happens until you press Approve. Common instructions, in English or Hinglish, are understood without an AI model.

`AI_EFFORT` in `.env` sets how hard Claude thinks (`medium` at first). Higher costs more.

## Show a new bill arriving

Drag a file from `data/try-these` into the Documents page, copy it into `data/inbox/bills`, or press "Send a sample bill". Any other bill picture needs Qwen or Claude.

## Folders

    data/      everything the agent reads
    server/    API, rules, worker, Claude agent, practice cases
    web/       screens (React)
    shared/    types used by both
    tests/     npm test
    storage/   the demo's own database (made on start)
    outbox/    what the agent sent or changed (made on start)

"Reset the demo" in the person menu, or `npm run reset`, puts everything back to the start. For coding: `npm run dev` and open http://localhost:5173.

## Marks on the papers

Red shows where the mistake is, gold shows the proof. The places on the sample pictures come from `server/words.json`, which was read once with OCR. On a picture that is not in that file, the agent's remark stands above the paper instead of on it.

**The page of one line** tells the whole case: what happened, the sum step by step, the proof, how the agent checked it, and what happens if nobody acts. The texts of the saved cases are in `server/practice/details.ts`, and a test works out every sum again. When Claude reads an item live, the page has no longer text for the lines Claude found wrong; the proof and the steps of the agent are still there. In the AI Purchase Executive a click on a part or a step also shows why it was done, the numbers and what comes next (`web/src/purchase/Because.tsx`).
