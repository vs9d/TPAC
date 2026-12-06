# Office ("مكتبي")

The owner's AI office inside the admin: `/ar/admin/office` (admins only; staff are sent back to the overview).

- **3D floor** (three.js, loaded only on this page): ten role desks in two zones, marketing and operations. Tapping a desk opens its card: the role's job, what it needs, what it may never do on its own, **live numbers from the store** for that desk, links to the admin sections it works from, and a button that copies the role's full instructions for a Claude Project. If the browser has no WebGL, the same desks show as a flat plan.
- **قراراتي (decisions)**: two lists.
  - *From the site now*: counted live on every visit, nothing stored. Orders waiting for confirmation, orders in production for over two days, new bulk requests, creator designs and creators waiting for review, reviews waiting for approval, open inquiries, pending online payments, low stock.
  - *Decisions from the roles*: things a role prepared that need the owner's yes or no. They're added by hand, or by pasting the «قراراتي» section of a role's reply, where each `- ` line becomes one decision. They're stored in `office_decisions`.
- **The roles never act on their own.** The office only reads the store and keeps the owner's decisions. Nothing is sent, published or paid from it.

## Enabling it in production

Run `supabase/add-office.sql` once in the Supabase SQL Editor (same file as migration `…039_office_decisions`). Until then, the page works and shows a note in place of the decisions list.

## Editing the roles

The texts live in `office/`: `00-company-brain.md`, `roles/*.md` and `app/roles.json` (card summary and admin links). After editing, run `node office/app/build.mjs`. It regenerates `src/lib/office/content.ts` for the admin and `office/app/index.html`, the standalone page. Each team has room for six desks.

The live figures per desk are defined in `src/lib/office/live.ts`.
