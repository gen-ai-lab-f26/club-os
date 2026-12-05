# INTENT.md, One-Page Product Brief

**Product** Docket · **Team** Zhizhe (Sophie) Jin, Eason (Yi) Wang · **Product Page** Pending GitHub Pages setup

## 1. Who is it for?
- **The person.** A student club president whose events are scattered across group chats, especially big WeChat groups that mix Chinese and English.
- **How we'll reach them to test.** Two or three presidents each try Docket in person on our laptop, in one 15-minute session with no coaching. We click Start over between people.

## 2. Their workflow today, and with our product
- **Today.** The president scrolls through long group chats to work out what changed for each event, who is waiting on them and what is still open. Then they keep it in their head or retype it somewhere else.
- **With Docket.** The president pastes the whole chat. Docket sorts it into events such as a GM, a mixer or a case comp, skips the small talk and updates each task. Every task is Not started, Asked, Confirmed, Done or Needs you. Decisions come with the original quote, two or three options and a drafted reply.

## 3. Our core claim
After pasting a day of group chat, a president can tell what changed and what needs them faster with Docket than by scrolling or reading a plain AI chat's answer. We haven't tested this with presidents yet.

## 4. Why not just use a plain AI chat?
Accuracy is not the reason. In our first five checks, a plain prompt to the same model scored 23 of 23 and Docket scored 22 of 23. A later version of Docket scored 21.

Docket's case is memory and a shorter read. Each paste updates the same board, and each change shows the message that proves it. We tested this with a two-day chat, where the plain prompt saw only the second day, like a fresh AI chat. Both found the two real changes. Docket showed 1 piece of old news as new in 122 words, and the plain answer showed 3 in 329 words. This isn't reliable yet. In 20 repeat runs, Docket left out all the old news 10 times.

## 5. Where a person checks the AI
The president reviews how every message was sorted, moves any that are wrong and applies the result. Nothing on the board changes before that. Only the president can close a decision. If two messages disagree on a fact, such as the room, the task stays Asked and shows both quotes. Docket never sends anything. The president edits and copies each reply.

## 6. What one run costs
- **Cost per run.** About $0.0003 on average across our first five checks, against about $0.0007 for the plain prompt. The checks had 8 to 40 messages, so a longer chat will cost more.
- **Speed.** About 1.5 seconds on average, against about 6 seconds for the plain prompt.
- **How we measured it.** We ran each check once with DeepSeek V4.1 Flash, added up the cost OpenRouter reported and divided by five. The full results are in [`TEST_LOG.md`](./TEST_LOG.md).

## 7. Your first 50 users
Start with presidents of NYU student clubs that run on WeChat. Ask each early tester to introduce one other president, then demo Docket at a club leadership meeting if there's interest.

## 8. Not building (yet)
- Automatic posting or messaging
- Automatic import from WeChat or email
- Slack for real clubs. For now Docket reads only a test workspace with made-up messages. It reads the last 24 hours by default when the page opens, at most once an hour, and changes nothing until the president applies it
- Reading screenshots
- Room reservations or reimbursement processing
- Accounts or a board shared with the e-board

The board is saved only in the browser where it was made, so it doesn't follow the president to another device.

## 9. Riskiest assumption
**First, the habit.** Presidents may not paste their chats every day. If they stop, the board goes out of date and Docket is no better than scrolling. The daily habit is not tested yet because of time. Next, we'll ask two or three presidents to use it for three days without reminders and count the days they paste.

**Second, model accuracy.** A cheap model may miss or misplace an update in a long, messy chat. One version we dropped put a new room on the wrong event in 4 of 10 runs. Our chats so far are all made up, so we still need to see how Docket handles the way real clubs talk.
