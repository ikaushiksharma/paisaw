# Paisaw: product requirements

A private web app for splitting trip and household expenses with friends, replacing Splitwise.
The name is paisa + seesaw: money that tips to one side until someone settles up. It was called Evenly until
another app with nearly that name turned up.

## 1. Why

Splitwise's free plan allows 4 expenses a day and keeps search, charts and default splits for paying
users. A trip passes 4 expenses before lunch. We need the core of Splitwise with no limits, at no cost.

**It works if** a whole trip and a month of household expenses can be run in it without anyone opening
Splitwise, and everyone agrees with the final numbers.

**Who uses it:** you and your friends, in groups of about 2 to 15. It is not a public product.

## 2. What we are building

### Homepage

- Lives at `/`, loads no login code, and explains the app with a seesaw anyone can play with: put things on
  either side and see who owes whom.
- "Open the app" replaces "Start a group" on a device that has used it. An installed app skips the page.
- Says how to install from the browser on an iPhone, Android and a computer, and offers a button where the
  browser allows one. There is a plain privacy page.

### Groups

- Create a group with a name, an icon and a currency (₹ by default).
- Add people by name. They don't need an account for you to start splitting.
- Share an invite link. A friend signs in with Google, picks their name from the list, and from then on
  sees the group with its full history. Someone not on the list can join as a new person.
- People you already share a group with can be added directly, without a new link.
- Remove a person only when their balance is zero. Their past expenses stay. The person who made the group
  can't be removed, because no one else can delete it.
- Two people in a group can't be given the same name.
- **Default split:** a group can start its new expenses with its own percentages or shares, for flatmates who split
  rent 40/30/30. Each expense can still be split another way, and earlier ones don't change. When someone joins or
  leaves, nobody has said what they should pay, so new expenses are split equally until it is saved again.
- **Budget:** a group can have one, and then shows how much is spent and left. Payments between people don't count.

### Moving from Splitwise

- New group has "Import it from Splitwise". It takes the CSV file Splitwise exports for one group and makes a
  new group with its people, expenses and payments. The file is read on the device.
- Before saving, it shows everyone's balance and checks it against the totals Splitwise wrote in the file.
- The others are added by name. They join with the invite link and pick their name, as in any group.
- The file only has what each person paid minus their share. With one payer that gives back the exact expense.
  With several, how much each one paid is a guess, which a note on the expense says. Balances are right.
- Expenses in another currency are converted at one rate per currency, which can be changed first.
- Rows that can't be used are listed with the reason. Importing a file twice makes two groups.

### Importing into a group that's already here

- The group's menu has "Import spreadsheet". It takes Splitwise's CSV file, or one downloaded from here.
- Each person in the file is matched to someone in the group, or added as someone new. Likely matches are
  filled in: the same name, or a first name that only one person on each side has.
- Entries with the same day, name and amount as one in the group are left out, so the same file can be imported
  again after more was added to it. They are listed, and can be ticked if they really are new.
- Before saving, it shows everyone's balance after the import and before it.
- "Undo" takes back the entries and the people it added. It is offered for 20 seconds. After that, entries
  are deleted one at a time.

### Archiving and deleting a group

- **Archiving is for yourself.** The group leaves your list and your choices for new expenses. Nothing changes
  for the others, and it can be taken back at any time.
- Archiving never hides money: its balance, spending, recent and repeating expenses stay on your home screen.
- **Deleting is for everyone,** and only the person who made the group can do it. It first shows who still owes
  whom, and offers archiving instead. It can't be undone from the app.
- Anyone else can leave once their balance is zero.

### Expenses

- **Adding one takes two fields: the amount and what it was for.** You paid, it is today, and it is split
  equally between everyone, unless you say otherwise. Three small buttons below change that.
- One-tap suggestions for the item, from what the group adds most.
- Optional: who paid (one person, or several with the amount each one paid), how it is split, date,
  category and note.
- Opening an expense shows who paid and each person's share. Editing is one tap further.
- Six ways to split:

| Method     | What you enter                | Example: ₹1,000 between A, B and C    |
| ---------- | ----------------------------- | ------------------------------------- |
| Equally    | Who is included               | 333.34 / 333.33 / 333.33              |
| Amounts    | Exact amount for each person  | 500 / 300 / 200, must add up to 1,000 |
| Percent    | Percentage for each person    | 50% / 30% / 20%, must add up to 100%  |
| Shares     | A ratio                       | 2 : 1 : 1 gives 500 / 250 / 250       |
| Adjustment | Extra or less for some people | A +100 gives 400 / 300 / 300          |
| Items      | The bill, and who had what    | Tax and tip follow in proportion      |

- The form shows each person's share as you type, and what is left to assign.
- Anyone in the group can edit or delete an expense. Deleted expenses can be restored.
- **Duplicate** starts a new expense with the same people, split, amount and category, dated today. It leaves out
  comments, history, the note and the repeat, and anyone who is no longer in the group.
- **Scan a bill:** a photo fills in the total and the items. It is read on the device and not uploaded. A
  price that can't be read for sure is left empty, so a person fills it in.
- **Attach the bill:** a photo can be kept with an expense, for when someone questions an amount. This is a separate
  choice from scanning, and needs internet. The browser makes it smaller first, to at most 400 KB, so thousands fit
  in the free database. Only people in the group can open it, and deleting the group deletes it.
- **Other currencies:** an expense can be entered in any of 14 currencies. It is converted to the group's
  currency at the day's rate, which can be changed to the one the bank used. Balances stay in one currency.
- **Comments and history:** each expense keeps who changed what and when, with comments in between.
- **Export:** a group can be downloaded as a spreadsheet from its menu, with a column for each person.

### Balances: the final difference

- **Home** is a dashboard. The two main things come first: the difference ("You are owed ₹2,450"), drawn as a
  scale that tips to the side with more money, and on wide screens a form that adds an expense without leaving
  the page. Phones open the same form from a floating button.
- Around them: your spending over six months and what it went on, each person with a Settle or Pay button,
  what repeats next, and the latest expenses. Phones also show the groups, which wide screens have in the
  sidebar.
- Different currencies are listed separately, never added together. The spending chart uses the currency most
  of your expenses are in.
- **Group:** your balance at the top, then who pays whom.
- **Simplify debts**, on by default and set per group: fewer payments, same totals. If A owes B ₹20 and
  B owes C ₹20, A pays C ₹20.
- **Settle up:** record a full or partial payment. The app records payments; it does not move money.
- **Remind:** a bell next to anyone who owes you in a group sends them a notification, at most once a day for each
  person, which the server checks. If it can't reach them, WhatsApp opens with the message filled in.
- **Share summary**, in the group's menu, makes an image with the total, each person's share and who pays whom. It is
  drawn on the device, and is downloaded where there is no share menu.

### Repeating expenses

- An expense can repeat every week or every month, set in its details. Rent on the 31st falls on the last
  day of shorter months.
- The server adds each copy when it is due, the next time anyone in the group opens the app. Missed dates
  are all added, once each.
- Only the newest copy repeats. Editing it changes the ones after it, and deleting it stops the series.

### Notifications

- When someone adds, edits, deletes or restores an expense, records a payment or writes a comment, everyone else
  in the group is told, even with the app closed. It says what changed and what the reader owes or gets back.
- The person who did it is not told. Renaming a group and other settings are quiet.
- An expense that repeats is announced when it is added, which is the next time anyone opens the app.
- More than five changes at once, such as an import, become one notification.
- Something added offline is announced when it syncs.
- Each person turns them on, on each device: from a line on the home screen, which can be put away, or from the
  account menu. Signing out turns them off for that device.
- Tapping one opens the expense.
- They are sent once. If the push service fails, that one is lost, and the app still has the change.

### Paying by UPI

- Everyone can save their own UPI ID, used in all their groups. Until a friend joins, anyone in the group
  can enter it for them. After that only they can change it, so no one can redirect their payments.
- When you owe someone in rupees, Settle up opens your UPI app with the amount filled in. A computer shows a
  QR code to scan.
- The app can't see whether the payment went through, so you record it afterwards.
- The person who was paid can tap **Got it** on a recorded payment, and the one who paid is told. This is only
  information: a payment counts in the balances either way. Changing the amount or the people takes it back.

### Your picture

- It comes from Google at first. Anyone can choose their own instead from the account menu, and go back.
- Drag the photo and zoom in to choose the part to use, also from the keyboard. The browser sends only that part, as
  a small square. It needs internet.
- It is kept in the database, at about 20 KB a person, so there is no file storage to set up.
- Only that person and those in a group that shows it can open it. Leaving the last such group ends that, apart
  from copies a browser already has.

### Deleting your account

- From the account menu. It first shows what is not settled, but doesn't stop anyone from leaving.
- The login, email address, picture, UPI ID and notifications are deleted at once.
- In groups with others, the person stays as a name without an account, so that every balance still adds up. If they
  come back, the invite link lets them pick that name again.
- A group they made passes to whoever has been in it longest. Groups no one else has joined are deleted.

### Look

- Bricolage Grotesque for headings and large figures, DM Sans for everything else.
- Cards on a quiet page, with one strong violet for the balance and the main button. Each group's balance card
  has the group's own colour.
- Green is money coming to you, orange is money you owe, and red is only for problems and deleting. Words say
  the same as the colour.
- Categories share five colours, checked for colour blindness, used the same in icons and charts.
- It has to look full with one friend and four expenses, not only with a year of data.
- Phones get a floating Add button and sheets that swipe away. The one for an expense takes the whole height, so
  the fields stay where they are when the keyboard comes or goes, and the button stays above it. Wide screens get a sidebar with all groups,
  and who pays whom next to the expenses.

### Categories

- About 20 fixed categories suited to trips and home: groceries, eating out, rent, utilities, fuel,
  taxis, stays and so on. The app suggests one from the description ("Uber" gives Taxi & auto).
- A Totals tab shows group spending by category, plus your own share.
- Search and filter expenses in a group.

### Offline

- The app installs to the home screen from the browser and opens with no internet.
- On Android and computers, a long press or right click on its icon offers **Add expense**. iPhones don't have this
  for web apps.
- Adding, editing, deleting and settling all work offline. Changes are kept in the browser's database
  (IndexedDB), balances update at once, and waiting items are marked.
- Changes are sent when the connection returns and the app is open.
- If a friend changed the same expense in the meantime, yours is not saved over theirs. The app shows it
  and lets you enter it again or discard it.
- Signing in for the first time, and joining a group, need internet.
- While changes are being sent, a small note says how many are left. If the server fails or can't be reached,
  a bar says so, says that everything is saved on the device, and has a button to try again.

## 3. Not in this version

| Left out                 | Reason                                              |
| ------------------------ | --------------------------------------------------- |
| Android and iOS apps     | Installs from the browser instead, as decided       |
| Expenses outside a group | Make a two-person group                             |
| Adding people by email   | A name is enough, and the invite link does the rest |
| Bank import, admin roles | Not needed among friends                            |

## 4. Rules for money

1. Amounts are stored as whole paise (integers), never decimals.
2. Shares always add up to the exact total. Leftover paise go to the shares that lost most to rounding,
   then in member order, so every device gets the same answer.
3. What was paid always equals what is owed, for every expense. The server checks this again and never
   trusts totals from the browser.
4. All balances in a group add up to zero.
5. Balances are always calculated from expenses. They are never stored, so they can't drift.

## 5. How it is built

| Part     | Choice                        | Why                                                                       |
| -------- | ----------------------------- | ------------------------------------------------------------------------- |
| App      | Next.js, TypeScript, Tailwind | One codebase and one deploy, with its own API routes                      |
| Login    | Better Auth with Google       | Free with no user limit, needs no domain, logins stay in our own database |
| Database | Postgres on Neon's free plan  | An expense and its shares save together or not at all; free plan has 1 GB |
| Hosting  | Vercel free plan, Singapore   | Neon has no Mumbai region; app and database must sit side by side         |
| Offline  | IndexedDB, a service worker   | Screens open from the device, not the server                              |

**Why not Go:** the time goes on the trip to the database, not on computation. A second language would add
work and save nothing.

**Why it will feel fast:** the page is a static file, screens draw from data already on the device, and
changes show before the server replies.

### How syncing works

One endpoint, `POST /api/sync`. The browser sends its waiting changes and the version of each group it
has. The server applies the changes in order, then returns only the groups that differ.

- Every record gets its ID in the browser, and every change has its own ID that the server remembers.
  Sending a change twice has no effect.
- Every expense has a revision number. An edit made against an old revision is refused.
- Comments don't raise the revision, so writing one never gets in the way of an edit.
- Local balances are the last server copy with waiting changes applied on top.

Up to 100 changes go at a time. Those to the same group are worked out together and written once, so a hundred
take about as long as one, even when the database is far away. If the database drops the connection halfway,
the server runs the request once more. Changes already saved are skipped, so nothing is doubled.

### Data

`users` · `groups` (currency, simplify, default split, budget, invite code, version) · `members` (name, linked user if joined) ·
`expenses` (amount, category, date, split method, revision, deleted time; a payment is an expense of kind
"payment") · `expense_shares` (per person: paid, owed, what was typed) ·
`expense_events` (comments and edits) · `applied_ops` · `pictures` · `bill_photos` · `reminders` · `sessions`, `accounts` and
`verifications` for the login

### Access

Every request checks that you belong to the group. Invite codes are random and can be reset, which stops
the old link.

## 6. Limits to know about

- **iPhone:** browsers there can't sync in the background, so changes go when the app is next opened.
  Safari may clear data of sites unused for a while, so friends should add it to the home screen.
- **Google login:** it works on addresses registered with Google, so not on Vercel's preview links. Google
  shows the site's address instead of the app's name until it has checked the brand.
- **Logins last 90 days** from the last use. Changes made offline after that wait until the next login.
- **Neon:** the free database sleeps after 5 minutes unused, so the first sync takes slightly longer. The
  screen doesn't wait for it.

## 7. Done when

Checked on 28 December 2026 in a real browser with two people, a production build and a Postgres server.
Google's side of the login was a stand-in, so that test people could sign in without real accounts.

- [x] Two people with separate accounts share a group and see the same balances.
- [x] All six split methods and several payers save, reopen and edit correctly.
- [x] An expense added offline survives a reload, syncs once, and is not duplicated.
- [x] Editing an expense someone else changed does not overwrite theirs.
- [x] An expense can be saved with only an amount and an item, using just the keyboard.
- [x] No problems found by the axe accessibility check, on phone and desktop sizes, in light and dark.
- [x] A photographed bill gives the right total. Tried on 8 made-up photos of one bill, tilted, blurred, faint
      and in shadow: 8 of 8 totals and 30 of 32 prices right, the other 2 left empty.
- [ ] Bill scanning works on real bills from real phones.
- [x] Someone outside a group can't read or change it.
- [x] Signing in, invite links on the way through a login, an expired login, and a second person on the same
      browser all behave, with a stand-in for Google.
- [ ] Signing in with real Google accounts works, on a computer and on a phone.
- [ ] It is comfortable to use on real phones, in light and dark, installed to the home screen.
