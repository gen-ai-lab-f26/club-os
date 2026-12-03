// All sample data lives here. Everything is made up. Replace this file to use real data.
//
// Statuses: not_started, asked, confirmed, done, needs_you.
// A needs_you task points to an entry in `decisions`.

const sampleChat = `[Mon 20:02] Amy: 大家今天辛苦了 🙏
[Mon 20:10] Daniel: hey! for friday, can we split the food 50/50? our share would be $120
[Mon 20:12] Daniel: also can you confirm your Thursday GM room? we want to cross-promote
[Mon 20:15] Jason: 哈哈哈哈哈
[Mon 21:04] Lin: 周五mixer的food我订好了，Joe's Pizza 6 large
[Mon 21:30] Amy: 谁明天去gym
[Mon 22:12] Lin: btw Kimmel 405 confirmed for Friday, not Silver anymore
[Mon 22:40] Rui: should we start planning winter formal? venue deposits are due Dec 15
[Mon 23:40] Kevin: anyone have the Canva link for the flyer
[Mon 23:41] Lin: pinned in group`;

export const data = {
  today: '2026-12-02', // the sample's "today". Set to null to use the real date.
  lastPaste: 'Sunday',
  sample: { source: 'CSSA board', text: sampleChat },

  // `keywords` are only used by the stand-in sorter.
  events: [
    { id: 'gm', name: 'Thursday GM', date: '2026-12-03', source: 'Slack',
      keywords: ['thursday', 'gm', 'speaker', 'poster'],
      tasks: [
        { task: 'Room', status: 'needs_you', detail: 'KMC backup found, $180.', decision: 'room' },
        { task: 'Speaker', status: 'needs_you', detail: 'No reply in 3 days.', decision: 'speaker' },
        { task: 'Poster', status: 'not_started', detail: 'Waits on the room.' },
        { task: 'Sign-up form', status: 'confirmed', detail: 'Live.' },
      ] },
    { id: 'mixer', name: 'Friday mixer with CSSA', date: '2026-12-04', source: 'Slack', staleSince: 'Sunday',
      keywords: ['friday', '周五', 'mixer', 'food', 'pizza', 'flyer', 'canva', 'kimmel'],
      tasks: [
        { task: 'Venue', status: 'not_started', detail: 'Silver, as of Sunday.' },
        { task: 'Food', status: 'not_started', detail: 'Not ordered, as of Sunday.' },
        { task: 'Flyer', status: 'not_started', detail: 'No update.' },
      ] },
    { id: 'case', name: 'Case comp', date: '2026-12-05', source: 'Slack',
      keywords: ['case', 'sponsor', 'judge', 'karpo'],
      tasks: [
        { task: 'Sponsor ask', status: 'needs_you', detail: 'Logo plus 2 extra minutes.', decision: 'sponsor' },
        { task: 'Teams', status: 'confirmed', detail: '5 confirmed.' },
        { task: 'Judges', status: 'confirmed', detail: '3 of 3 confirmed.' },
        { task: 'Recap video', status: 'asked', detail: 'Asked marketing, no date yet.' },
      ] },
    { id: 'rec', name: 'E-board recruiting', date: '2026-12-06', source: 'Slack',
      keywords: ['recruit', 'application', 'interview', 'form '],
      tasks: [
        { task: 'Form wording', status: 'needs_you', detail: 'Still says "only undergrads".', decision: 'form' },
        { task: 'Interview slots', status: 'done', detail: 'Posted Monday.' },
      ] },
  ],

  // Calls only the president makes, in the order they're shown.
  // `proof` points to a message in `chats`. `result` is what the task becomes after that choice.
  decisions: [
    { id: 'room', title: 'Approve $180 for a backup room', due: 'Today', to: 'Events lead',
      why: 'Spending over $100 needs a president\'s ok.',
      stakes: 'Marketing can\'t make the poster until there\'s a room.',
      proof: [{ chat: 'events', index: 2 }],
      options: [
        { label: 'Approve $180', consequence: 'Book KMC today.',
          draft: 'Approved. Please book KMC today and send the room number to marketing and the co-host.',
          result: { status: 'asked', detail: 'Approved. Waiting for the KMC booking.' } },
        { label: 'Move it online', consequence: 'Free. Expect fewer people.',
          draft: 'Let\'s move Thursday online. Please set up the link and tell marketing.',
          result: { status: 'asked', detail: 'Moving online. Waiting for the link.' } },
        { label: 'Keep looking', consequence: 'Decide again tomorrow at noon.',
          draft: 'Keep looking until noon tomorrow. If nothing turns up, book KMC.',
          result: { status: 'asked', detail: 'Still looking, until noon tomorrow.' } },
      ] },
    { id: 'sponsor', title: 'Sponsor wants a logo and 2 extra minutes', due: 'Today', to: 'Tom',
      why: 'Partners hear back from a president.',
      stakes: 'You promised the logo in October. The extra time is new.',
      proof: [{ chat: 'tom', index: 0 }, { chat: 'growth', index: 0 }],
      options: [
        { label: 'Yes to both', consequence: 'Two minutes fit in the judging buffer.',
          draft: 'Hi Tom, happy to do both. Your logo will open the event and you\'ll have 2 extra minutes.',
          result: { status: 'confirmed', detail: 'Logo and 2 extra minutes.' } },
        { label: 'Logo only', consequence: 'Offer a recap feature instead.',
          draft: 'Hi Tom, the logo is no problem. We can\'t add time this round, but we\'d love to feature you in our recap.',
          result: { status: 'confirmed', detail: 'Logo only, plus a recap feature.' } },
      ] },
    { id: 'speaker', title: 'Speaker hasn\'t replied in 3 days', due: 'Tomorrow', to: 'Outreach director',
      why: 'The event is tomorrow and there\'s no backup.',
      stakes: 'Outreach asked Saturday. Nothing since.',
      proof: [{ chat: 'outreach', index: 0 }],
      options: [
        { label: 'Ask outreach to call today', consequence: 'And line up a backup by tonight.',
          draft: 'Can you call the speaker today? If we don\'t hear back by tonight, let\'s line up a backup.',
          result: { status: 'asked', detail: 'Outreach is calling today.' } },
        { label: 'Switch to an e-board panel', consequence: 'No outside speaker needed.',
          draft: 'Let\'s do an e-board panel Thursday instead. Can you help me pick 3 people today?',
          result: { status: 'asked', detail: 'E-board panel. Picking 3 people.' } },
      ] },
    { id: 'form', title: 'Nobody owns the form fix', due: 'Sun', to: 'Outreach director',
      why: 'Three people were asked, so nobody has it.',
      stakes: 'A grad student already thought the role wasn\'t open to them.',
      proof: [{ chat: 'grad', index: 0 }],
      options: [
        { label: 'Give it to outreach', consequence: 'They own the form.',
          draft: 'Can you remove "only undergrads" from the application form today?',
          result: { status: 'asked', detail: 'Outreach has it.' } },
        { label: 'Do it yourself', consequence: 'A two-minute edit.', draft: '',
          result: { status: 'not_started', detail: 'You\'re fixing it yourself.' } },
      ] },
  ],

  // The chats behind each quote, for "Open the chat".
  chats: {
    events: { title: '#events', sub: 'Slack', messages: [
      { who: 'Outreach director', time: 'Mon 5:00pm', text: 'What is the room for Thursday?' },
      { who: 'Events lead', time: 'Mon 5:13pm', text: 'We couldn\'t book one, we used all our connections.' },
      { who: 'Events lead', time: 'Tue 10:12am', text: 'Backup room at KMC is $180 for 2 hours. Need an ok from a president to book it.' },
    ] },
    outreach: { title: '#outreach', sub: 'Slack', messages: [
      { who: 'Outreach lead', time: 'Sat 4:10pm', text: 'Who is confirming Thursday\'s speaker? I haven\'t heard back from them.' },
    ] },
    growth: { title: '#growth', sub: 'Slack', messages: [
      { who: 'You', time: 'Oct 14, 3:30pm', text: 'Their logo goes on the opening slide, and a shoutout in the recap.' },
    ] },
    tom: { title: 'Email from Tom', sub: 'Pasted Tuesday', messages: [
      { who: 'Tom, Karpo', time: 'Tue 9:02am', text: 'Could we get our logo on the opening slide and 2 extra minutes to present our case? Please let us know by Wednesday.' },
    ] },
    grad: { title: '#grad', sub: 'Slack', messages: [
      { who: 'Grad lead', time: 'Mon 12:24pm', text: 'Could we edit the form so it doesn\'t say "only undergrads"?' },
    ] },
  },

  // What the stand-in sorter "understands". Written for the sample chat only.
  // Delete this along with keyword-sorter.js once /api/sort is in place.
  sortRules: [
    { match: /kimmel 405/i, event: 'mixer', task: 'Venue', status: 'confirmed',
      detail: 'Kimmel 405, moved from Silver.', change: 'Venue is now Kimmel 405' },
    { match: /joe's|food我/i, event: 'mixer', task: 'Food', status: 'confirmed',
      detail: 'Lin ordered 6 pizzas from Joe\'s.', change: 'Food is ordered' },
    { match: /canva/i, event: 'mixer', task: 'Flyer', status: 'asked',
      detail: 'Being made. Link pinned in the group.', change: 'Flyer is in progress' },
    { match: /50\/50/, event: 'mixer', task: 'Cost split', status: 'needs_you',
      detail: 'Co-host asks 50/50.', change: 'A new call for you, the cost split',
      decision: {
        title: 'Split mixer food 50/50, our share $120', due: 'Today', to: 'Daniel',
        why: 'Money with a partner club, so it\'s your call.',
        stakes: 'Lin already ordered the food. Daniel is waiting for an answer.',
        options: [
          { label: 'Agree to 50/50', consequence: '$120 from the events budget.',
            draft: 'Sounds good, 50/50 works. Lin already ordered 6 large from Joe\'s, I\'ll send you our half.',
            result: { status: 'confirmed', detail: 'Agreed to 50/50, $120.' } },
          { label: 'Offer drinks instead', consequence: 'No cash from us.',
            draft: 'Lin already ordered the pizza on our side. Could we cover drinks instead of splitting the food?',
            result: { status: 'asked', detail: 'Offered drinks instead.' } },
          { label: 'Ask the treasurer first', consequence: 'Daniel waits a day.',
            draft: 'Let me check with our treasurer today and get back to you before Wednesday.',
            result: { status: 'asked', detail: 'Checking with the treasurer.' } },
        ],
      } },
    { match: /gm room/i, event: 'gm', task: 'Room', status: 'asked',
      detail: 'KMC backup found, $180. Co-host is asking too.', change: 'Adds context to your room call' },
    { match: /winter formal/i, event: 'new', new_event: 'Winter formal', task: 'Venue deposit', status: 'not_started',
      detail: 'Due Dec 15. Rui raised it.', change: 'Starts winter formal planning' },
  ],
  newEventWords: /formal|retreat/i,
};
