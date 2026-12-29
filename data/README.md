# Data folder

This is everything the agent reads. It stands in for the real systems. All data is made up.

| Folder | Stands in for |
|---|---|
| inbox/ | New bills, supplier statements and customer payment advices |
| erp/ | Exports from the ERP (Dynamics 365): orders, receipts, bills, ledger, price lists, plan |
| mailbox/ | Purchase and accounts mailboxes |
| quality/, stores/ | Inspection reports, signed receipts |
| contracts/ | Rate contracts, price approvals, agreements |
| customer-files/ | Files from the customer's supplier portal |
| statements/ | Papers behind supplier statements |
| bank/, gst/ | Bank file, GSTR-2B and the GST IMS list |
| sales/ | Everything for the AI Sales Executive: price list, customers, freight, enquiries, open and old quotations |
| try-these/ | Sample bills. Copy one into inbox/bills while the agent is running and it picks the bill up by itself |

The agent reads the files again every time it looks, so a change here shows up at its next check.
What the agent sends or changes is written to `outbox/` in the main folder. Nothing in this folder is changed by the agent.
