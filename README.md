# PaperTrail order tracker

Order tracking for PaperTrail's operations team, plus a customer status page and a "today's focus" list.

**Stack:** Next.js 14 (App Router) · TypeScript · Prisma · SQLite

## Run it (Node 18.18 or newer)

```bash
npm install        # installs everything and generates the Prisma client
npm run setup      # creates the SQLite database and loads data/orders.json
npm run dev        # opens at http://localhost:3000
```

Run the tests with `npm test`. To reset the sample data at any time, run `npm run setup` again.

"Today" is **Monday 11 January 2027**. It is set in one place: `src/lib/config.ts`.

| Page | What it is |
| --- | --- |
| `/` | Order list for the operations team (filters, next stage, hold, history) |
| `/track` | Customer status page |
| `/focus` | Part 2: which orders to work on first |

## How the code is organised

- `src/lib/domain.ts` holds all the business rules as plain functions: working days, due dates, late / at risk, stage moves, what a customer may see, and the focus ranking. It has no database or framework code, so it is easy to test.
- `src/lib/service.ts` is the only code that changes orders. Every change is checked against the rules and saved in one database transaction, so calling the API directly cannot break the rules.
- `src/app/api/**` contains thin route handlers. `src/app/**/page.tsx` contains the screens.
- `prisma/seed.ts` loads and cleans the sample data. `tests/domain.test.ts` tests the rules.

## Choices I made where the rules or data were unclear

- **Due date:** day 1 is the first working day after `receivedOn` (Monday to Friday, no public holidays). The due date is day N for the service. An order received on a weekend starts counting on Monday.
- **Late and at risk:** late means the due date is before today and the order is not delivered. At risk means due today up to 2 working days ahead. Delivered orders are neither.
- **A hold does not pause the clock.** The brief does not say it should, and the data only tells me when a hold started, not how long earlier holds lasted. So an on-hold order can still be late (PT-1009 is). This is easy to change later.
- **Dates are stored as `YYYY-MM-DD` text** so time zones can never move a due date.
- **PT-1003:** the email had capital letters and a trailing space. Emails are trimmed and lower-cased on import and again when a customer looks up an order.
- **PT-1007 and PT-1008:** same customer, service and date. They may be a duplicate, but I cannot be sure, so both are kept and flagged in the list instead of being merged or deleted.
- **PT-1009:** on hold with no reason. It is imported as "Reason not recorded (legacy data)" and flagged. Every new hold must have a reason.
- **PT-1007, PT-1008, PT-1011:** the customer needs the document before our target allows. They are not marked late because they are not late, but the needed-by date is shown and used in Part 2.
- **Order history:** every change records the action, the stages it moved between, a note (the hold reason), who did it and when. The time is the real server clock. "Stage since" uses the app's "today".
- **Two people clicking at once:** an update only succeeds if the stage is still what was read. Otherwise the second person gets a clear error and can refresh.
- **Customer page:** it shows the first name, the service, a progress tracker in plain words, and an expected date only if that date is still in the future. It never shows the internal hold reason, who changed what, whether we are late, the email address, or any other order. A wrong reference and a wrong email give the same message, so order numbers cannot be guessed. The lookup uses POST so the email never appears in a URL.

## Part 2: which 10 orders should she work on?

Each open order gets a **slack** number: the working days left until its deadline, minus the stages still to go (assuming one stage a day). The deadline is our due date, or the date the customer needs it if that is earlier. The lowest slack comes first, and ties go to the older order. Held and delivered orders are skipped because she cannot move them today. The page shows a reason for every pick and lets her change how many she can do. I chose this because it turns lateness, customer promises and remaining work into one number she can read at a glance.

**Where it picks badly:** an order that is past due but sitting at "Submitted", waiting on an outside authority, ranks near the top even though she can do nothing on it. A quick job she could finish in minutes ranks lower.

**What I would ask her before building more:** Which stages need her own action and which are waiting on others? Roughly how long does each stage take? Is a late order worse than missing a customer's date? Should any customers jump the queue?

## The tool that was new to me


Prisma was new to me. I learned it from the official Prisma docs and by building this project: I wrote the schema, used `prisma db push` to create the SQLite database, and used the generated client for the queries and the transaction in `service.ts`. One thing that confused me was that SQLite has no enum type, so I stored stages as text and checked them in `domain.ts` instead. I was also confused when my API returned 404 and then 405: the files were named `routes.ts` instead of `route.ts`, and two route files contained each other's code. The `grep` command showed me which was which.

## How I used AI


I used Claude (Anthropic) to plan the project, generate the first version of the code, and explain each file step by step. I then built it myself file by file and checked it: I ran the 12 unit tests, tested the API with `curl` (for example that putting a delivered order on hold returns a 409 error), and clicked through every screen. Things I had to fix along the way: the Next.js 14.2.18 version in `package.json` had a security warning, so I upgraded to a patched 14.2.x release; the route files had the wrong name; and two route files had the wrong code. I can explain every function in `domain.ts` and `service.ts`.

## What is unfinished and what I would do next

- There is no login. The "your name" box is trusted, and the customer lookup has no rate limit.
- The tests cover the business rules only. There are no API or browser tests yet.
- A hold does not pause the deadline, there are no public holidays, and orders cannot be created or edited.
- The app is not hosted. It runs locally.
- Next I would add API tests, let a hold pause the clock if the operations team wants that, and add a way to merge duplicate orders.

**Time spent:** about 5 hours 