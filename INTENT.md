# INTENT.md, One-Page Product Brief

**Product** Docket · **Team** Zhizhe (Sophie) Jin, Eason (Yi) Wang · **Product Page** https://gen-ai-lab-f26.github.io/club-os/

## 1. Who is it for?
- **The person.** The president of an NYU student club that runs through an e-board. Our first two users are on the team: Eason is a president of a club whose e-board works in Slack, and Sophie is president of a club whose e-board works in WeChat.
- **How we'll reach them to test.** Two or three NYU club presidents outside the team each try Docket in person on our laptop, in one 15-minute session with no coaching. We click Start over between people.

## 2. Their workflow today, and with our product
- **Today.** Work passes between e-board members in chat threads and the weekly meeting, and it drops at the hand-off. Nobody owns posting the room. A decision said aloud in the meeting never reaches the person who needs it. The president finds out late and chases. In two weeks of one club's real Slack, the room hand-off slipped three times, one recap video took five follow-ups over twelve days, and marketing posted the wrong food details. In the other club, venue details for a Halloween event reached the president late, the venue ran over budget and the team improvised a backup.
- **With Docket.** The club's work sits on one board of projects, each a list of steps with a date, an owner and a status. The overview shows at most three things that need the president, ranked by code: a step with no owner, a decision, or something late. Each comes with an offer the president takes in one tap, such as "Make Priya the owner", and can undo. For a new project, Docket drafts the steps, and each step cites a club rule or a past project.
- **Status on Dec 7.** The overview, one-tap actions, project pages and New project run on a made-up sample club. **Add update** connects the chat sorting our six checks test to those screens: the president pastes a chat or types a line, reviews every change next to the message it came from, and nothing changes until they apply. On Dec 7 it ran with the live model. A made-up chat that fits the sample board sorted as expected. A real chat about an event that wasn't on the board was filed under the wrong project, so a change to a project the text never names is now left out until the president puts it back.

## 3. Our core claim
From the same week of club messages, a president finds every hand-off that needs them, and settles each in one tap, faster with Docket than by scrolling the chats or reading a plain AI chat's answer. Two presidents outside the team explored Docket on Dec 7, with no task and no timing, so the claim itself is still untested.

## 4. Why not just use a plain AI chat?
Accuracy is not the reason. On our five single-chat checks, a plain prompt to the same model scored 23 of 23 and Docket scored 22 of 23.

Docket's case is what a chat can't do.
- **It remembers.** Each update lands on the same board. In our two-day check, Docket reported only the two real changes, in 96 words. The plain prompt, which like a fresh chat saw only day 2, repeated four pieces of old news in 311 words. Earlier versions were less reliable here, so we treat this as promising, not proven.
- **Code covers the model's slips.** Code ranks what needs the president. It drops any suggested step whose source doesn't exist, and flags a room that may sit under the wrong event. In 30 sorts of one long chat the model misfiled a room 9 times, and the flag caught all 9. That is a best case, because we wrote the rule after seeing the mistake.
- **It changes the board.** A chat answers. Docket's offer assigns the owner or records the decision, with the quote that proves it and an Undo.

## 5. Where a person checks the AI
Nothing changes without the president. Every card is an offer, and nothing happens until they tap it. A chat update shows each proposed change next to the message behind it, and applies only after review. If two messages disagree on a fact, such as the room, Docket shows both and leaves it open. AI-drafted steps show their source and can be renamed or deleted before the project is added. Docket never sends anything to anyone.

## 6. What one run costs
- **Sorting a chat.** About $0.0003 to $0.002 per run. Five checks of 8 to 40 messages averaged $0.0006 in our latest run, and 36 Slack messages averaged $0.0018 and 8 seconds.
- **Drafting a project's steps.** About $0.0002 and 1 to 2 seconds.
- **How we measured it.** DeepSeek V4.1 Flash through OpenRouter, using the cost OpenRouter reports for each run. The full results are in [`TEST_LOG.md`](./TEST_LOG.md).
- **50 users, per month.** One sort a day each is 1,500 runs, about $2.70 in model cost at $0.0018 a run. Hosting is one always-on [Render](https://render.com/pricing) Starter web service at $7. There is no database, because the board is saved in the browser. About $10 a month in all, or $0.20 per president. We haven't load-tested one instance with 50 people.
- **Per president.** One sort a day over a 15-week semester is 105 runs, or about $0.20 in model cost. Our price idea, $40 per club per semester, is untested. We meant to ask each outside tester what they would pay. The notes from the two sessions on Dec 7 have no answer.

## 7. Your first 50 users
1. The presidents we already know, starting with the co-presidents of Eason's club.
2. NYU's [300+ all-university clubs](https://www.nyu.edu/content/nyu/en/life/student-life/getting-involved/clubs-and-organizations.html). Each club's leaders can be reached through NYU Engage, and we ask the student activities office to share Docket with club presidents.
3. School-based clubs, starting with Stern's Inter-Club Council.
4. Referral: each president who keeps using Docket introduces one more.

## 8. Not building (yet)
- Sending messages or reminders. Docket's follow-ups are shown, not sent
- Automatic import from WeChat or email
- Slack for real clubs. Docket reads only a test workspace with made-up messages, with read-only access
- Reading screenshots
- Room reservations or reimbursement processing
- Accounts or a board shared with the e-board. The board is saved only in the browser where it was made

## 9. Riskiest assumption
**First, follow-through.** A tap in Docket changes the board, but nobody else hears about it, because Docket doesn't send anything yet. If the new owner never finds out, the hand-off still drops. An outside tester asked for the same thing, so after Assign or Ask, Docket now shows a message to copy. The president still has to send it, and we haven't checked whether they do.

**Second, the habit.** The board is only as fresh as the last update. If presidents stop pasting chats, it goes out of date, like the shared spreadsheet one of our clubs kept forgetting to update. Not tested yet. Next, two or three presidents use it for three days without reminders, and we count the days they update it.

**Third, real chats.** We have read one real chat, and it broke Docket twice (see [`TEST_LOG.md`](./TEST_LOG.md), section 4). Every other chat we tested is made up. A cheap model may still misplace an update in the way real clubs talk, especially in mixed Chinese and English.
