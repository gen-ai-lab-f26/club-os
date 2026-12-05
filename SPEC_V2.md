# Docket v2 spec

This replaces the current UI direction. Mockups are in `design/mocks/` (keep that folder out of git, it has real club names). Build with made-up data only.

## Why v2

We read two weeks of a real club's Slack (events, marketing, outreach). The same problems came up again and again.

- The room handoff slipped three times. Events didn't have a confirmed room, and marketing couldn't post until they had at least a building.
- Decisions made in the e-board meeting never got written down. Marketing posted the wrong food info because "I said it during the meeting."
- The president spent her time chasing. One recap video took five follow-ups over twelve days.
- Club rules got missed. Engage needs 10 business days for food to be reimbursed.
- Real decisions were scattered across threads (merch money that expires, how many people to hire).

The president already gets reports and skims them. A report says what's wrong. Docket hands over one thing to do, done in one tap, or does it itself.

## Core rule

Every item on the overview either gets done in one tap or isn't shown. Docket's job is to clear the president's plate, not keep them informed.

## User

A club president. It has to work for any club, not only event-heavy ones, so the unit is a **project** (an event, a post, a hire, a merch order, anything).

## Layout

Sidebar, top to bottom.
- Overview
- Projects, with one small "+" next to the label. Two groups underneath, Events and Other work, sorted by date.
- How we work
- Settings at the bottom. Start over lives inside Settings.

Remove the old bottom-left stack (Paste a chat, Quick note, Start over).

Top bar on every page. Date or context on the left. On the right, a quiet "Slack synced 9:02" line with a small green dot, then one "+ Add update" button.

## Screen 1. Overview (landing page)

Mock `overview.png`.

1. Headline in Georgia, like "Mostly on track. 3 things need you." The second sentence is in the warm red.
2. **Needs you** cards, at most 3, ranked in code (not by the AI). Kinds and labels:
   - No owner (a step due within 5 days has no owner)
   - Decision (two options side by side, one marked as recommended with a short reason)
   - Stuck (a step past its date with nothing new)
   - Late (owner said a new date)
   Each card has a small label (kind and project), a one-line headline, one fact line, then an offer line with 1 or 2 buttons. The offer is always something Docket can do, like "Make Shreeya the owner? I'll remind her the moment the room is set."
3. **New project spotted** card on top when Docket finds something new in Slack. "Add it" or "Not a project." Mock `spotted.png`.
4. **Everything you're running**. One row per project with a color dot, name, date plus one calm line, and a status on the right ("On track", "Needs you" pill, "Late").
5. At most one small question at the bottom ("One question, when you have a sec") with tap answers.

Never show chase counts or who failed. No "asked 5 times."

## Screen 2. Project page

Mocks `project-event.png` and `project-other.png`. Events and other work use the same layout.

- Context line (date, type), big Georgia title, one line on who runs it.
- Left column, "What has to be true, and by when". Each step has a due date, title, an owner chip, a status chip and a one-line note. Highlight the one step that matters most. A step with no owner gets a red "No owner" chip.
- Right column, one of two panels.
  - "How we work", the club rules that apply here, each with its source (person and channel, or past event). Last line says "Wrong or missing? Edit it. Your edits always win."
  - "What I'm doing", Docket's next actions, like "Checking in with Shreeya Monday at 10am" and "If it isn't up by Tuesday night, I'll tell you."

Statuses. Not started, Asked, Tentative, Confirmed, Done. Flags on top of status: No owner, Late, Needs you. Tentative is new, for things like "Stern, probably KMC."

## Screen 3. New project

Use `design/mocks/new-project.html` as the exact reference for layout, motion and copy. Open it in a browser.

- "+" opens a modal. Fields are Name, "What is it about" (optional) and When, with a segmented control (Deadline, Date range, ASAP).
- Two actions, "I'll add steps myself" (link) and "Break it down for me" (primary, slowly rotating dark border, small sparkle).
- Thinking state. Four lines appear one at a time with a spinner that turns into a green dot. A soft cream shimmer sweeps the box.
- Steps fade in one by one. Each AI step has a small tag with the reason and its source ("How we work" or "Past events"). Steps can be renamed inline, deleted, or added at the bottom.
- "Add project" adds it to the sidebar with a soft highlight and a short toast.
- Colors stay warm and neutral. No purple or blue gradients.

## Screen 4. Add update

Mocks `add-update.png` and `review.png`.

- One box for everything. Paste a chat, paste meeting notes or just type. Hint says "I'll figure out which projects it touches." Footer says "Nothing changes until you review it."
- Review screen, "I updated N things". Pasted text on the left, changes on the right, each as project, bold change, and a "before → after" line.
- Anything unsure becomes a question with tap answers.
- If a decision in the notes hasn't shown up in Slack, flag it and offer to tell the person who needs it ("Marketing hasn't heard about the food. Should I tell Janice?").

## Screen 5. Drafted message

Mock `email.png`. A drafted email or Slack message with Send, Edit and "Copy instead". Below it, "After you send, I'll watch for the reply..." Tone is warm and polite (greeting, thanks before the ask, easy out, full signature). In the demo, Send does not actually send. It copies and logs.

## Screen 6. How we work

A simple page listing club rules. Each has text and a source. Add, edit, delete. User edits always win over anything the AI learned. Seed it from data.

## Agent layer and guardrails

- Docket's planned actions show up as "What I'm doing" lines and as offers on cards.
- Permission levels. Reminders to e-board members are allowed without asking. Anything to someone outside the club, or anything involving money, needs approval. For Tuesday, nothing is really sent. Actions are logged and shown.
- Keep everything that already works in `/api/sort` (schema check and retry, quote check, task-ID check, dedupe, keyword fallback, run log).
- New `POST /api/breakdown`. Input is name, note, when and the rules list. Output is steps JSON, each with title, due, why and source (a rule id or a past project). Code rejects any step whose source doesn't exist. If the model fails, fall back to a plain template for that kind of project.
- Extend update sorting to accept meeting notes and return "decided but not shared" items.
- Ranking for Needs you lives in code, so it's predictable.

## Data shape

- projects[] with id, name, type (event or other), note, when {kind deadline|range|asap, date, end}, steps[]
- steps with id, title, due, owner, status, flags, note, why, source
- rules[] with id, text, source
- agent_plan[] with project id, action, when
- Seed data is made up but mirrors the mocks (a GM with a tentative room and no owner for posting, a late recap video, a merch decision with expiring money, e-board hiring on track). Use roles or invented names, never real ones.

## Style

Warm and calm.
- Background #FBF7EF, cards #FFFFFF, soft fill #F1E9DA, ink #1F1C17, muted #6C6457 and #8B8274, rules #ECE4D4.
- Warm red #B2532F on #F7DCD0 for No owner and Needs you. Amber #8A6516 for decisions. Green #3F7D55 for Done and Confirmed. Blue #3D63A8 only for Tentative.
- Headings in Georgia, body in Helvetica Neue or system sans.
- Cards have 24px radius, rails are 8px soft color bars on the left of each Needs you card.
- Buttons are dark ink fills or outlined, 12px radius.
- Plain voice everywhere. Short sentences. No "AI" labels or jargon.

## Out of scope for Tuesday

Really sending messages, sign-in, WeChat screenshots, multiple users, voice input.

## Build order

One slice at a time. Run tests after each. Ask before every commit.

1. Restyle plus new sidebar plus overview rendered from seed data with code ranking.
2. Project page with the new statuses and both right panels.
3. New project modal plus `/api/breakdown` with fallback.
4. Add update with the review screen and meeting notes.
5. Drafted message plus "What I'm doing".
6. How we work page.
7. Update TEST_LOG.md (add a breakdown check that every step cites a real source, plus one adversarial note) and INTENT.md (new pain evidence, the one-tap rule).
