<p align="center"><img src="web/public/icon.png" width="120" alt="Den Duty raccoon with the sun"></p>

<h1 align="center">Den Duty</h1>

<p align="center">A self-hosted, tablet-first family chore tracker. Chores, points, goals and rewards, run by a very tidy raccoon.</p>

Den Duty is the sibling of [Nighttime Ninja](https://github.com/Spacegoose02/Nighttime-Ninja) (the kitchen manager) and shares its setup, sign-in and look.

**Contents:** [Screenshots](#screenshots) · [What it does](#what-it-does) · [Quick start with Docker](#quick-start-with-docker) · [Settings](#settings) · [How points work](#how-points-work) · [Putting it on the internet](#putting-it-on-the-internet) · [Apps](#apps) · [Home Assistant](#home-assistant) · [API](#api) · [Development](#development) · [Privacy](#privacy) · [Guides](#guides)

## Screenshots

Click any picture for the full size.

### For kids

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/top-features/kidboard.png"><img src="docs/screenshots/top-features/kidboard.png" width="260" alt="A kid's board"></a><br>**Kid board**: chores, goals, routines and the den message | <a href="docs/screenshots/top-features/routine-player.png"><img src="docs/screenshots/top-features/routine-player.png" width="260" alt="Routine player"></a><br>**Routine player**: one big step at a time | <a href="docs/screenshots/top-features/allowance.png"><img src="docs/screenshots/top-features/allowance.png" width="260" alt="Allowance jars"></a><br>**Allowance**: Spend, Save and Give jars |
| <a href="docs/screenshots/rewards-shop.png"><img src="docs/screenshots/rewards-shop.png" width="260" alt="Rewards shop"></a><br>**Rewards shop** | <a href="docs/screenshots/family-goal.png"><img src="docs/screenshots/family-goal.png" width="260" alt="Family goal bar"></a><br>**Family goal**: everyone's share in their color | <a href="docs/screenshots/parents/kid-list.png"><img src="docs/screenshots/parents/kid-list.png" width="260" alt="A kid's grocery list"></a><br>**Lists and grocery requests** |
| <a href="docs/screenshots/school-math/school-kid.png"><img src="docs/screenshots/school-math/school-kid.png" width="260" alt="School work on a kid's board"></a><br>**School work**: what's due | <a href="docs/screenshots/school-math/way-hops.png"><img src="docs/screenshots/school-math/way-hops.png" width="260" alt="Math facts helper, frog hops"></a><br>**Math facts helper**: one fact, many ways | <a href="docs/screenshots/learning/question.png"><img src="docs/screenshots/learning/question.png" width="260" alt="A Learning time question"></a><br>**Learning time**: a few questions a day |

### For parents

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/parents/home.png"><img src="docs/screenshots/parents/home.png" width="260" alt="Parent home"></a><br>**Parent home**: review queue and every kid at a glance | <a href="docs/screenshots/top-features/chore-editor.png"><img src="docs/screenshots/top-features/chore-editor.png" width="260" alt="Chore editor"></a><br>**Chore editor**: schedules, due times, turns | <a href="docs/screenshots/photo-review.png"><img src="docs/screenshots/photo-review.png" width="260" alt="Photo proof in the review queue"></a><br>**Photo proof and cheers** |
| <a href="docs/screenshots/top-features/recap.png"><img src="docs/screenshots/top-features/recap.png" width="260" alt="Weekly recap"></a><br>**Weekly recap** | <a href="docs/screenshots/parents/weekly-archive.png"><img src="docs/screenshots/parents/weekly-archive.png" width="260" alt="Weekly archive with charts"></a><br>**Stats and weekly archive** | <a href="docs/screenshots/parents/parent-duty.png"><img src="docs/screenshots/parents/parent-duty.png" width="260" alt="Parent Duty board"></a><br>**Parent Duty** |
| <a href="docs/screenshots/ask/judge.png"><img src="docs/screenshots/ask/judge.png" width="260" alt="Judge Trash Panda"></a><br>**Ask page**: Judge Trash Panda settles it | <a href="docs/screenshots/school-math/math-parent.png"><img src="docs/screenshots/school-math/math-parent.png" width="260" alt="Math facts parent view"></a><br>**Math facts**: the fact garden | <a href="docs/screenshots/learning/parent.png"><img src="docs/screenshots/learning/parent.png" width="260" alt="Learning time parent view"></a><br>**Learning time**: skills by subject |
| <a href="docs/screenshots/parents/lists.png"><img src="docs/screenshots/parents/lists.png" width="260" alt="Shared family lists"></a><br>**Shared family lists** | <a href="docs/screenshots/parents/themes.png"><img src="docs/screenshots/parents/themes.png" width="260" alt="Some of the themes"></a><br>**27 themes** | <a href="docs/screenshots/parents/phone-more.png"><img src="docs/screenshots/parents/phone-more.png" width="160" alt="The parent app on a phone"></a><br>**On a phone** |

### Doctors and health (parents only)

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/doctors-appointments.png"><img src="docs/screenshots/doctors-appointments.png" width="260" alt="Doctors appointments"></a><br>**Appointments, goals and progress** | <a href="docs/screenshots/doctors-meds.png"><img src="docs/screenshots/doctors-meds.png" width="260" alt="Medicines"></a><br>**Medicines** | <a href="docs/screenshots/doctors-health.png"><img src="docs/screenshots/doctors-health.png" width="260" alt="Health card"></a><br>**Health card** |
| <a href="docs/screenshots/doctors-log.png"><img src="docs/screenshots/doctors-log.png" width="260" alt="Mood and behavior log"></a><br>**Log** of mood, behavior, symptoms, sleep | <a href="docs/screenshots/doctors-kid-practice.png"><img src="docs/screenshots/doctors-kid-practice.png" width="260" alt="Kid practice mode"></a><br>**Kid practice mode** | <a href="docs/screenshots/doctors-summary.png"><img src="docs/screenshots/doctors-summary.png" width="260" alt="Visit summary"></a><br>**Visit summary** and [share links](docs/screenshots/doctors-share.png) |

### Family wall

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/wall/family-wall.png"><img src="docs/screenshots/wall/family-wall.png" width="260" alt="Family wall"></a><br>**Family wall** on the tablet | <a href="docs/screenshots/wall-extras/wall-drawing.png"><img src="docs/screenshots/wall-extras/wall-drawing.png" width="260" alt="Drawing board"></a><br>**Drawing board** | <a href="docs/screenshots/wall-extras/screensaver.png"><img src="docs/screenshots/wall-extras/screensaver.png" width="260" alt="The Den Daily screensaver"></a><br>**Screensaver: The Den Daily** |

### Home map

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/home-map/map-inked.png"><img src="docs/screenshots/home-map/map-inked.png" width="260" alt="Home map, inked look"></a><br>**Inked** | <a href="docs/screenshots/home-map/map-arcade.png"><img src="docs/screenshots/home-map/map-arcade.png" width="260" alt="Home map, arcade look"></a><br>**Arcade** | <a href="docs/screenshots/home-map/map-bunker.png"><img src="docs/screenshots/home-map/map-bunker.png" width="260" alt="Home map, fallout-shelter look"></a><br>**Fallout shelter** |

### Holiday mode 🎄

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/holiday/wall.png"><img src="docs/screenshots/holiday/wall.png" width="260" alt="Holiday family wall"></a><br>**Countdown and North Pole cams** | <a href="docs/screenshots/holiday/kid-board.png"><img src="docs/screenshots/holiday/kid-board.png" width="260" alt="Holiday kid board"></a><br>**Elf of the day and nice list** | <a href="docs/screenshots/holiday/sleigh.png"><img src="docs/screenshots/holiday/sleigh.png" width="260" alt="Sleigh tracker"></a><br>**Sleigh tracker** |
| <a href="docs/screenshots/holiday/family-nice-list.png"><img src="docs/screenshots/holiday/family-nice-list.png" width="260" alt="Family nice list"></a><br>**Family nice list** | <a href="docs/screenshots/holiday/naughty-points.png"><img src="docs/screenshots/holiday/naughty-points.png" width="260" alt="Giving naughty points"></a><br>**Nice and naughty points** | <a href="docs/screenshots/holiday/naughty-list.png"><img src="docs/screenshots/holiday/naughty-list.png" width="260" alt="Naughty list on a kid's board"></a><br>**Naughty list** cutoff |

### Settings

| | | |
| :---: | :---: | :---: |
| <a href="docs/screenshots/settings/home.png"><img src="docs/screenshots/settings/home.png" width="260" alt="Settings, Home tab"></a><br>**Tabs** for Home, Family, Points, Apps | <a href="docs/screenshots/settings/find.png"><img src="docs/screenshots/settings/find.png" width="260" alt="Settings find box"></a><br>**Find** any setting | <a href="docs/screenshots/settings/apps.png"><img src="docs/screenshots/settings/apps.png" width="260" alt="Settings, Apps tab"></a><br>**Apps**: linked services |

## What it does

- **Homes with parents and kids.** Parents have accounts; kids get a profile with an **animal-friend avatar** (raccoon, fox, panda, bunny, kitty, bear, puppy, koala or tiger, in one of 14 outfits), a color, an optional **4-digit PIN** and an optional **birthday**. The age updates itself, tailors chore ideas, and gives kids under 6 a picture-first board.
- **Family tablet.** Pair a tablet to your home and it shows every kid's raccoon. Kids tap theirs (plus their PIN) to see their day. It signs itself out after a few idle minutes, and it can never approve anything.
- **Chores** with an icon, points, and a schedule: **every day**, **specific weekdays**, or **just once**, assigned to one or more kids.
- **Done → review → points.** Kids tap a chore when it's done; it waits for a parent. Parents **approve** (or send it back with a note) from the review queue. Every approval writes one row to an **append-only points ledger**, so balances are always explainable. Mistakes are undone with a reversing entry, never by editing history.
- **Goals and rewards** per kid (“Ice cream trip, 20 points”). Kids watch the progress bar fill; parents tap **Redeem** to hand over the reward and spend the points.
- **Your own currency.** Points are called **Shinies ✨** by default; rename them and pick an icon per home (Acorns 🌰, Stars ⭐, Bucks 🪙…).
- **Kid kanban board**: To do → Doing → Waiting for a grown-up → Done, with big buttons, plus goal progress, recent points and a weekly agenda. **Parent view**: review queue, per-kid summary (points this week, chores done, level, streak), a week grid and a points history.
- **Bonus chores** kids can opt into for extra points: open to everyone or to chosen kids, for every kid or first-come (one per day).
- **Family goals**: one goal the whole family works toward (“🦁 Trip to the zoo, 300 points together”). Every point a kid earns from then on fills it, nobody's points are spent, and the bar shows each kid's share in their color on their board and the family wall.
- **Rewards shop**: stock it with rewards and prices (“🍦 Ice cream, 20 points”, optionally only so many). Kids see how close they are, buy on their own board with a big confirm step and confetti, and the reward shows up on your Home page to hand over or refund.
- **Surprise bonus** (Settings, off by default): on some days a kid finds a wiggling gift box on their board. Opening it hands them one of today's bonus chores, worth double.
- **Photo proof and cheers**: tick “📸 Ask for a photo” on a chore and kids snap a picture when they finish (shrunk on the device, kept 30 days in the data folder). You see it in the review queue, and can approve with a cheer (🌟 Superstar!, 🙌 High five!, 💪 So strong!, 🏆 Champion!) that pops up on the kid's board.
- **More schedules**: besides every day, some weekdays and once, a chore can repeat **every few days** (every 3 days, every 2 weeks…) or **monthly** on a day (short months use their last day). Any regular chore can have a **due time** ("by 7:30 am") and fewer points if it's finished late; the review queue marks late ones.
- **Routines**: make chores steps of a **morning**, **after school** or **bedtime** routine, in order, each with a timer. Kids see a card per routine and tap **Start** for a full-screen player: one big step at a time with a countdown ring, a big Done button and confetti at the end. Ready-made steps for each routine.
- **Taking turns**: with two or more kids, a chore can rotate instead of going to everyone: a new kid **each time** it comes up (Mon/Wed/Fri alternates fairly) or **each week**, in the order you picked them.
- **Auto-approve**: tick "Trust it" on a chore and a kid's done counts straight away (the ledger says ✨ Auto-approved), so parents only review what matters.
- **Allowance & jars** (💰 Allowance, off by default): turn points into money at your own rate, split into **Spend, Save and Give** jars by your percentages. Pay a **weekly allowance** on a chosen day, add birthday money, take money out with a reason, move it between jars, and reward saving with **monthly interest** on the Save jar. Kids see their three jars on their board. Like points, it's an append-only ledger.
- **Push notifications** (Settings → Notifications): parents' phones and browsers buzz when a chore is waiting, a kid asks for help, buys a reward or wants to buy back time, a reminder or refill comes due, a goal is reached, and when the weekly recap is ready. The family tablet can turn them on too and gets friendly nudges 15 minutes before a chore's due time. Standard Web Push, with keys made by your server; nothing goes through a third-party service other than the browser's own push service.
- **Read-aloud**: a 🔊 button reads chores, routine steps, the den message and money jars out loud using the device's own voice, or a natural-sounding **[Kokoro](docs/read-aloud.md)** voice from your own Kokoro server (Settings → Read-aloud voice). On by itself for kids on the picture board, or always/never per kid in Kids → Edit. The routine player reads each step as it starts.
- **Weekly recap**: when a new week starts, Home shows last week's recap: each kid's points and chores done next to the week before, perfect days, streaks, their best chore and the one most often missed, plus "cheer about" highlights and "work on together" notes. Step back through earlier weeks.
- **Quick rewards** a parent hands out in one tap (“🤝 Helped someone +3”), and **penalties** with a reason, which kids see worded gently. Balances stop at zero unless you allow negatives in Settings.
- **Reward votes**: parents suggest rewards, kids vote on the tablet (counts stay hidden until a parent picks), parents choose the winner.
- **Raccoon levels** (Kit → Scout → Sneak → Shadow → Ninja → Master Ninja → Legend) from lifetime points and redeemed goals. Levels unlock 6 extra outfits kids can pick themselves.
- **Badges and streaks**: 16 achievements for firsts, totals and streaks (days in a row with every chore done).
- **Stats with charts**: points per week compared across kids, points per day, chores done vs due by week, which chores get done, and level / streak / trend tiles. A **Doctors panel** (practices per week by area, goal progress, goals reached, appointments kept and coming up, practice streak) and a **Goals panel** (goal progress, reached and redeemed by week, average time to reach a goal). Every chart has a table view.
- **Doctors page per kid** (parents only): appointments (doctor, speech, feeding, OT, PT, behavioral, dental), goals by area with progress notes and a progress chart, and notes. Turn each section on or off per kid. Goals can **earn points** for each practice and when they're reached, and can have a **practice schedule** (some weekdays with an optional time, or one date): scheduled practices show on the calendar, where parents tick them off. You can choose to show a kid their own goals and next appointments; notes always stay private.
- **Doctors, the health side** (parents only): tabs for **Medicines** (dose times to tick off, as-needed doses, a supply that counts down and makes a refill reminder, last-30-days adherence, and an optional “kid can tick it off” button on the tablet; today's doses also show on the parent home), a **Health card** (allergies, conditions, blood type, insurance, notes for a babysitter or the ER, a care team with tap-to-call, vaccines and a height / weight chart), and a **Log** of mood, behavior, symptoms and sleep with weekly charts, most common entries, time of day and triggers. Appointments get **questions to ask** before the visit and a **follow-up** after it (what they said, which questions got answered, quick goal updates).
- **Kid practice mode**: turn it on for a Doctors goal and the kid gets a ▶️ Practice button with big picture steps and a timer ring. “I did it!” waits for a parent on the home screen; approving it counts as that day's practice and pays the practice points.
- **Visit summary, sharing and export**: a one-page summary per kid (health card, goal progress and practice, medicines, log, visits, notes, next visit's questions) to print or save as a PDF. Private **share links** for a therapist or doctor show only the goals you pick (optionally the log and medicines, never the health card, insurance or contacts), can take their progress notes, expire, and can be turned off. Download everything in Doctors as JSON, or the log, doses and goal notes as CSV.
- **Ask Dr. Bandit** (optional, with AI ideas on): a raccoon doctor answers a parent's questions about a kid in a few practical sentences, using only the kid's age, the Doctors sections you follow and your goal text. Every answer says it's general information to talk over with your child's doctor or therapist, not medical advice, and points to your doctor or emergency services for anything urgent. A short history you can clear. With the Behavioral section on, quick topic buttons (anger, sadness, worry, frustration, meltdowns, transitions, bedtime…) ask for age-appropriate ideas for feelings and behavior.
- **Ask page: Judge Trash Panda, Dr. Bandit and Coach Ringtail** (optional, with AI ideas on, parents only): tell Judge Trash Panda each kid's side of an argument and he makes the fairest call, says what each kid can try next time, gives a plan to fix it now, and a verdict to read aloud. Kids' names are swapped for placeholders before anything is sent, and the last 20 rulings are kept. Two open chats sit next to him: Dr. Bandit for everyday health questions not tied to one kid, and Coach Ringtail for behavior, consequences and whether something deserves a time-out (and how long). Pick a kid to share just their age. Both say when to see a real professional and flag anything urgent.
- **Family wall**: the family tablet opens to a wall view of every kid at once (clock, chore progress rings, points, goals, streaks, badges earned today, the den message), with today and tomorrow, school lunch and reward votes along the bottom. It refreshes itself, dims at night on a schedule, drifts a few pixels to avoid burn-in, and keeps private things (Doctors goals, take-aways, time-outs) off unless you allow them in Settings. Kids tap their card to sign in.
- **Helpdesk**: on their board, a kid asks a grown-up for help with big quick picks (homework, school project, fix something, buy something, a ride…), optional words and a “by when”. Parents see waiting requests on the home screen (and in Home Assistant) and say yes, which adds a card to that kid's Parent Duty board (due date on the calendar), or “not this time” with a kind note. The kid follows each ask: waiting, yes, in progress, done. Only parents and that kid ever see it. Open requests per kid are capped (10 by default, or no limit, in Settings).
- **Reminders** (parents only): “call to book Ava's dentist”, with an optional date and time, a kid tag and a repeat (every 6 months for checkups). Overdue and due-today ones stand out on the parent home; dated ones show on your calendar and calendar feed; Home Assistant gets counts and a reminder_due event. A “make an appointment” reminder books straight into Doctors.
- **Per-kid AI switch**: AI ideas can be turned off for one kid in Kids → Edit; then nothing about them is sent and built-ins are used instead.
- **Per-kid page switches**: turn whole pages (Chores, Parent Duty, Time-outs, Goals & rewards, Stats & badges, Doctors, Calendar) off for one kid in Kids → Edit. They disappear from that kid's tablet, your views, stats, calendar links and Home Assistant; nothing is deleted.
- **Calendars**: a private ICS link per home and per kid with one line per kid per day (“Ava has 5 chores”, with the list inside) and appointments for Google Calendar, plus subscribed ICS feeds such as school lunch menus or Nighttime Ninja's meal plan, shown right on the weekly agenda. The in-app **Calendar** has a **Month** view (the default) and a Week view, remembered per device, with the same per-kid lines plus scheduled practices and Doctors appointments (kids see those only when you share Doctors with them). Tap a day to open it.
- **AI ideas** (optional, off by default): paste your own Anthropic API key in Settings and get age-appropriate suggestions on the goal, chore and penalty forms, plus **daily practice ideas on the Doctors page and the parent home**: speech, OT and an **anger / big-feelings** idea (off by default, needs the Behavioral section), each switchable per kid, with “Another idea”. Uses Claude (claude-opus-5-5 by default). Only ages, areas and goal text are sent, never names or notes. Therapy suggestions are labeled as general ideas to talk over with your child's therapist or doctor, not medical advice.
- **Parent Duty**: a board per kid of the things parents need to do for them (forms, projects, things to buy), plus a general list. Due dates show on the parents' week and calendar feed. Kids don't see it. **Close** a card (📦) when it's handled, done or not needed, with an optional note: it moves to that board's **History**, where you can search, reopen or delete it. Done cards close themselves after 30 days.
- **Weekly archive** (Stats → Weekly archive): every finished week is written down per kid (points, chores done vs due, perfect days, streak, bonus chores, penalties, rewards and every chore's result) and kept even when chores change. Step through the weeks, compare any two side by side, see the trend over every archived week, and download it all as CSV. A week stays open for late approvals for 7 days after it ends, then it's frozen.
- **Time-outs**: pause something for a while (“No Roblox”, 2 days) with a reason and an optional later start. The kid sees it worded kindly with a countdown. You can let them **buy time back with points** (a price per hour or per day, up to a cap): they ask on the tablet, you approve, and only then are points spent through the ledger. End early or add time any time. Active time-outs show on the parent home and in Home Assistant.
- **Daily den message**: a short, upbeat note on each kid's screen about keeping their room (their den) tidy. Written by AI when AI ideas are on (only the age is sent; the name is filled in on your server), once per kid per day; otherwise picked from a rotating built-in set.
- **Room chores**: chores have a Room category with ready-made room chores (make bed, toys away, laundry in the hamper…).
- **27 themes**, from Sunny and Dino to Space, Volcano, Toxic, Storm, Glam, Clubhouse, Blocky and Obby, plus two high-contrast ones. Pick one for the home, and each kid can have their own on their board.
- **Strong sign-in** carried over from Nighttime Ninja: passwords (scrypt), **two-factor codes** with recovery codes, **passkeys**, **Google** (OIDC), any **OpenID Connect** provider, **forward-auth** from TinyAuth-style proxies, invite-only sign-up, rate limiting, signed-in device list, **pairing codes**, and name-only quick sign-in that only works on your home network.
- **LootDen link** ([LootDen](https://github.com/Spacegoose02/lootden) is the family's game library): a time-out can **lock games in LootDen** (all of them, or just Roblox), LootDen can keep games closed until **today's chores are done**, shop rewards with **🎮 game minutes** turn into LootDen bonus time by themselves (and show as handed over here), and reaching a **family goal** unlocks a LootDen game night. With LootDen's address and a token in **Settings → LootDen**, the **family wall** shows who's playing what, the next game night and a slideshow of the family's screenshots (use a kid profile's LootDen token so only kid-safe things show). LootDen's game night calendar feed can be added under Calendars → Subscribe. LootDen talks to `/api/v1/homes/:homeId/gaming` with a control token.
- **BookBandit link** ([BookBandit](https://github.com/Spacegoose02/bookbandit) is the family's book library and reader): reading in BookBandit counts toward each kid's **Reading practice** (minutes, the practice's points once a day, waiting for an OK unless the practice is trusted), and finishing a book can pay a **Finished a book** bonus, once per book (Settings → BookBandit). BookBandit talks to `/api/v1/homes/:homeId/reading/report` with a control token. See [docs/bookbandit.md](docs/bookbandit.md).
- **Dendrop link** ([Dendrop](https://github.com/Spacegoose02/dendrop) is the family's chat app): Dendrop shows each kid's chores under their name and posts Den Duty news in a family channel and a parents channel. A time-out can also **pause the kid's chat in Dendrop**, for the whole time-out or **until today's chores are done**; Dendrop tells the kid why, kindly, and opens chat again by itself. Dendrop reads `/api/v1/homes/:homeId/gaming` and `/events` with a read token.
- **My teams** (Settings → Sports tracker): each kid's favorite teams from your [sports tracker](https://github.com/Spacegoose02/sports-tracker), as big team-colored cards on their board: the live score with a pulsing LIVE dot (and confetti when their team scores), a countdown to the next game ("2 more sleeps" on the picture board), the TV channel and the last result. The family wall shows a line per team. Give each kid a tracker account, follow their teams there and paste the private key from its Account page (Connect other apps) into their row; the key stays on your server, and if the tracker is down the board shows the last scores for a few hours, then a friendly "can't get the scores" note.
- **Home map** (🗺️ Home map, with Settings → Apps → Home map): your house drawn floor by floor, tied to **Home Assistant**. Snap a photo of a floor plan or a sketch on paper and Claude traces it into rooms (or start from a simple plan and drag corners), add furniture, and pick each room's lights and motion sensors. Lit rooms glow, a tap switches a room's lights, and **footprints walk through rooms** where a motion sensor sees someone. Three looks: an **inked** plan on old paper, a neon **arcade** screen, or a green **fallout-shelter** terminal. It can go on the family wall as a House tile (kids may switch lights there if you allow it). The Home Assistant token stays on your server, and screens only ever see on / off.
- **Today's weather** (Settings → Weather Scout): link your [Weather Scout](https://github.com/Spacegoose02/weather-scout) server and every kid's board gets a weather card: the temperature in kid words, what to bring (rain jacket, mittens, sunscreen…), **Rocky the raccoon dressed for today** (raincoat, mittens, sunglasses…), a green / yellow / red **recess light**, and National Weather Service alerts worded for kids. The family wall shows it for the whole family. Make an app key in Weather Scout (Family & settings → Connected apps) and paste it with Weather Scout's address; the key stays on your server, and if Weather Scout is down the last weather shows for a few hours.
- **AI assistants (MCP)**: Den Duty is an MCP server at `/api/v1/mcp`, so Claude Code, Claude Desktop or any MCP client that can send a token can use it with a home API token: "what's left for Ava today?", "approve everything that's waiting", "add milk to the grocery list", "remind me to book the dentist every 6 months". A read token only gets the tools that look. See [docs/ai-assistants.md](docs/ai-assistants.md).
- **Home Assistant**: per-kid sensors (points, chores left, waiting for approval, streak, level, time-outs), actions to mark chores done, approve them and give or take points, and events by webhook. See [docs/home-assistant.md](docs/home-assistant.md).
- **Family calendar events and two-way sync**: add family events (practice, birthday parties, school nights) for everyone or one kid, or **📸 snap a flyer** and AI reads the dates into events you check before saving. Link **Google**, **Outlook** or **iCloud / any CalDAV** calendar: events you add here go out to it, and its events come in as read-only lines on the calendar, the wall and the ICS feed. See [docs/calendar-sync.md](docs/calendar-sync.md).
- **Shared family lists** (🛒 Lists): groceries, packing and to-dos with tick-offs, on the parent app, kid boards (for lists kids may add to), the family wall and by voice or Home Assistant.
- **Grocery requests with [Nighttime Ninja](https://github.com/Spacegoose02/Nighttime-Ninja)**: link it in **Settings → Nighttime Ninja** (its address and a home API token), then tick “Kids' picks are requests” on a list. Kids tap tiles of the family's usual groceries (or type their own) and each pick goes to Nighttime Ninja's **Shopping → Requests** tab. A parent says yes there, onto the shopping list they choose, or no, and the kid's list shows “Yes! On Weekly” or “Not this time”. Asks made while Nighttime Ninja is down are sent later. A kid's Helpdesk **Buy something** ask goes there too.
- **Wishlists with [Wishes](https://github.com/Spacegoose02/wishes)**: link it in **Settings → Wishes** (its address and an API key from Wishes' Connected apps) and match each kid to their Wishes profile. A kid's Helpdesk **Add to my wishlist** ask goes straight onto their Wishes list, where it waits for a grown-up's OK, and the kid sees “Sent to your wishlist!”. If Wishes turns it away (no list yet), the ask stays on the Helpdesk and a parent sees why.
- **Caregivers and two homes**: a separate caregiver join code gives a grandparent or sitter the day-to-day only (board, calendar, kids, lists), optionally until a date; health, money, feelings and settings stay hidden. Full parents can change anyone's access. A **two-homes schedule** (week on, week off, every other weekend, 2-2-3, weekends, plus one-off dates like camp) pauses a kid's chores on days they're away, and the board and wall say where they are. Turn it on in Settings → Home (off by default).
- **School work** (🎒): homework, tests and projects with due dates per kid. Kids see a due list on their board (late, due today, coming up), tick off project steps, tap “I studied” for a test and “Turned in!” for homework (it waits for a grown-up when it pays points). They show on the calendar, the parent home lists what's due this week, a test can get its score afterwards, and a “Math Test” already on the family calendar turns into tracked school work in one tap.
- **Math facts helper** (🧮): for kids who find multiplication and division facts hard to remember. Any fact is shown different ways: a memory trick (the 9s finger trick, doubles, fives as half of tens, rhymes like “6 and 8 went on a date… 48”), equal groups with sharing for division, an array you can turn around, frog hops on a number line, breaking it apart into easier facts, its fact family, a story with the kid's name, or Rocky (AI) explaining it another way. A few gentle “remember cards” a day bring back the facts they miss, with no timer. Parents pick the tables and see the fact garden, tricky facts, and which ways help their kid most.
- **Learning time** (🎓): a few quick questions a day at each kid's grade, lined up with the Virginia Standards of Learning (pre-K uses Virginia's Foundation Blocks). Math, reading and words, science, and history: 4th grade includes Virginia Studies (the five regions, Jamestown, the Revolution in Virginia). A **Talk & play** level has tap-the-picture questions for kids working on speech, read out loud. Big answer buttons, a second try after a miss, then the answer and why. Skills a kid misses come up more often. The grade is a per-kid setting (or by age, with Virginia's Sept 30 kindergarten cutoff) and moves up by itself each July. Parents see days practiced, right-the-first-time by subject, skill stars and what needs practice.
- **Holiday mode** (🎄, off by default): turn it on now or between two dates and every board and the family wall get a Christmas countdown with snow, an **elf of the day** with a joke and a small kind task kids tick off for points (checked by a grown-up), a **nice list** meter read from the points ledger, a **sleigh tracker** that follows Santa across the world to your house on the big night, and the **North Pole cams**. After [Nordpol Card](https://github.com/DKAnord/nordpol-card) by DKAnord (MIT); the cam scenes stream from its release and are never copied in. See [docs/holiday.md](docs/holiday.md).
- **Santa TV** (with Holiday mode): the sleigh tracker as a live TV channel with an M3U link and guide for BingeBandit, Plex, Jellyfin or VLC. It follows Santa city by city, cuts to short clips (YouTube videos, live streams, or a city's own clip when Santa lands there) and plays a radio station, like a SUB/WAVE Christmas station, as the sound. See [docs/holiday.md](docs/holiday.md#-santa-tv).
- **Nice and naughty points** (with Holiday mode): a grown-up taps 😇 or 😈 on a kid's Nice list card (or the family **Nice list** card on the parent home) to add or take off 1 to 10 points on the nice meter, with an optional reason the kid sees in their 📜 Elf log. They only move the meter, never the kid's points, allowance or stats, and can be taken back. Below the **naughty list cutoff** (35 by default, 0 turns it off) a kid gets a 😈 Naughty badge and the North Pole cams lock until they earn enough nice points; everyone else gets a 😇 Nice badge. See [docs/holiday.md](docs/holiday.md#nice-and-naughty-points).
- **Practice and habits**: reading, instruments, homework and other habits with a timer, a weekly target and points.
- **Screen-time bank**: approved chores earn minutes, kids can swap points for more, and a timed session counts down on the board with daily and bank limits; Home Assistant can switch the TV or console off when time's up. See [docs/screen-time.md](docs/screen-time.md).
- **Feelings check-in**: kids tap how they feel each day (and why, if they like); parents see the week and can get a buzz for hard feelings.
- **Rocky's den**: each kid's own little room they decorate with points (levels unlock fancier things). It gets messy when chores slip and sparkles when they're done.
- **Chore trading**: siblings swap today's chores or team up and split the points, with a parent check by default.
- **Family meeting**: a guided weekly sit-down with last week's results, cheers, votes and each kid's plan for the week.
- **Photo frame** on the family wall: an Immich album and this week's photo-proof highlights.
- **Drawing board** on the family wall: tap 🎨 Draw for a full-screen finger-paint pad (colors, brush sizes, eraser, undo), pick who drew it and hang it on the wall. The newest drawings show on the wall and its screensaver; parents can take any down in Settings → Family wall. On by default.
- **Wall screensaver, The Den Daily** (Settings → Family wall, off by default): after a few idle minutes the wall becomes a family front page with a big clock, moving pictures from the photo frame and drawing board, and today's headlines (who finished everything, badges, streaks, goals, events, lunch). Any tap wakes it.
- **Voice**: spoken answers and "I finished the dishes" through Home Assistant Assist. See [docs/voice.md](docs/voice.md).
- **Offline tablet**: the family tablet keeps working when the Wi-Fi drops. Pages come from a saved copy, and chores, habits and feelings a kid taps wait in an outbox and send themselves when it's back.
- **Languages**: kid boards, the kid picker, the family wall and read-aloud in **English, Spanish or French**, for the whole family or per kid. The parent app stays in English.
- **Backups**: nightly copies of the database, and make, download, upload and restore for server admins.
- **Runs everywhere**: Docker (with an Unraid template), any browser, a Windows EXE and an Android APK.

## Quick start with Docker

```bash
docker run -d --name den-duty -p 8080:8080 -v ./data:/data ghcr.io/spacegoose02/den-duty:latest
```

Open http://localhost:8080. The first person to sign up becomes the server admin. Then:

1. Create your home, add your kids (**Kids → Add a kid**) and some chores (**Chores → New chore**).
2. Set up the family tablet: in **Settings → Family tablets** tap **Get a tablet code**, then on the tablet open the site, choose **I have a pairing code** and type it. (Or tap **Make this device the family tablet** on the tablet itself.)
3. Kids tap their raccoon and get going. Parents approve from **Home**. A parent can also sign in on the tablet with the small **🔒 Parents** button; signing out returns it to the kids' screen.

Or with Compose: copy `.env.example` to `.env`, adjust it, and run `docker compose up -d`.

### Unraid

In the Docker tab choose **Add Container** and set **Template** to this URL, or drop the file into `/boot/config/plugins/dockerMan/templates-user/`:

```
https://raw.githubusercontent.com/Spacegoose02/Den-Duty/main/unraid/den-duty.xml
```

## Settings

All settings are environment variables. See [.env.example](.env.example).

| Variable | What it does |
| --- | --- |
| `PUBLIC_URL` | The address people use, e.g. `https://chores.example.com`. Needed for Google sign-in and passkeys. |
| `DATA_DIR` | Where the SQLite database lives (`/data` in Docker). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Turn on Google sign-in. See [docs/google-sign-in.md](docs/google-sign-in.md). |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_NAME` | Sign in with your own OpenID Connect provider. See [docs/single-sign-on.md](docs/single-sign-on.md). |
| `FORWARD_AUTH_HEADER`, `FORWARD_AUTH_TRUSTED` | Let a reverse proxy like TinyAuth sign parents in. See [docs/single-sign-on.md](docs/single-sign-on.md). |
| `SIGNUP_MODE` | `invite` (default, needs a home join code), `open`, or `closed`. Admins can change it in Settings. |
| `LOCAL_LOGIN` | Name-only quick sign-in for parents: `lan` (home network only), `off`, or `anywhere`. It never opens a server admin's account from the network, because anyone on the Wi-Fi can type a name. |
| `ADMIN_QUICK_SIGNIN` | `true` lets quick sign-in open a server admin's account from the home network again. Only for getting back in if the admin has no password yet: set one in Settings → Sign-in and security, then remove this. |
| `TRUST_PROXY` | Reverse proxies allowed to set X-Forwarded headers. Defaults to loopback and private networks. |
| `SESSION_SECRET` | Optional. Generated and saved in the data folder if empty. |
| `DOWNLOADS_DIR` | Folder of app files (EXE, APK…) offered on the `/download` page. Defaults to `downloads` in the data folder. |
| `DOWNLOADS_FALLBACK` | Where `/download` links when the folder has no file for a device: the newest GitHub release by default, `off`, or another URL. |
| `TZ` | Fallback time zone for new homes. Each home stores its own (set from the browser, changeable in Settings), so “today” flips at your midnight. |

## How points work

- A chore's **instances** are created per kid per due day, up to today. Future days are shown as *planned* and aren't stored, so editing a chore changes them automatically. Days nobody opened the app are filled in, so missed chores still show.
- Status goes **to do → waiting → done** (or **try again** with a parent's note). A parent ticking a chore off directly counts straight away.
- `points_ledger` is append-only: SQLite triggers refuse updates and deletes. A kid's balance is the sum of their rows; “points this week” counts everything earned in the week (spending on rewards doesn't reduce it).
- Goals measure against the balance. Redeeming writes a negative `redeem` row for the goal's points.
- Penalties are `adjust` rows with a negative amount and a reason. By default they stop at zero: a penalty takes what's there and refuses when the balance is empty. Undoing an approval can still dip below zero, because it corrects a mistake rather than punishing.
- Levels use lifetime earnings (chores and bonuses, minus undone approvals) plus 20 per redeemed goal, so spending and penalties never lower a kid's level.
- A streak day is one where every regular chore due was approved (today, “waiting for a grown-up” counts too). Days with nothing due don't break a streak, and bonus chores never count against it.

## Putting it on the internet

1. Put it behind a reverse proxy with HTTPS (Nginx Proxy Manager, SWAG, Caddy, Traefik or a Cloudflare Tunnel) and set `PUBLIC_URL` to the https address. Passkeys and Google sign-in need this.
2. Keep `SIGNUP_MODE=invite` so only people with one of your homes' join codes can make accounts.
3. Parents should set a password and turn on two-factor or add a passkey in **Settings → Sign-in and security**. Quick sign-in keeps working at home but is refused from the internet. (The app tells home from internet by IP address, so always go through the reverse proxy. If you forward a port straight to the container, set `LOCAL_LOGIN=off`.)
4. Family tablets use a long random device token, not a password. Unpair a lost tablet in **Settings → Family tablets**. Kid PINs are rate limited.

## Apps

Your server has a public **download page** at `/download` (linked from the sign-in screen and Settings → Family tablets). It offers the newest app for the visitor's device, shows the server address to type into the app, and has a QR code to open the page on a phone. Put the files in the `downloads` folder inside your data folder (`/data/downloads` in Docker, or set `DOWNLOADS_DIR`), for example `DenDuty-Setup-0.1.0.exe`, `DenDuty-Portable-0.1.0.exe` and `DenDuty-v0.1.0.apk`. For anything missing from that folder, the page links to the newest GitHub release instead (set `DOWNLOADS_FALLBACK=off` to turn that off, or point it at your own mirror).

- **Windows**: the installer or portable EXE from [Releases](../../releases). On first launch, enter your server's address. Change servers from the app menu.
- **Android (phones and tablets)**: the APK from [Releases](../../releases). Enter your server's address, then either pair it as the family tablet (Settings → Family tablets → Get a tablet code) or sign yourself in (Settings → Pair a device).
- **Any browser**: open your server and use “Add to Home screen”.

Both apps are thin wrappers around your server's web app (`apps/launcher`, `apps/desktop`, `web/capacitor.config.ts`), so they always match the server version.

<a href="docs/screenshots/parents/download.png"><img src="docs/screenshots/parents/download.png" width="420" alt="The /download page"></a>

Building them yourself:

```bash
npm run dist --workspace apps/desktop          # Windows installer + portable EXE in apps/desktop/release
cd web && npx cap add android && cp -r android-res/. android/app/src/main/res/ && npx cap open android   # then Build → Build APK
```

Pushing a tag (`git tag v0.1.0 && git push --tags`) builds the Docker image, the EXE and the APK in GitHub Actions. `npm run icons` regenerates every icon from the logo drawing, plus the [brand/](brand/) folder (logos, app icons, wordmarks, Dr. Bandit and the avatars).

## Home Assistant

Create a token in **Settings → Home Assistant and automations**, then add a REST sensor:

```yaml
rest:
  - resource: http://YOUR-SERVER:8080/api/homes/YOUR-HOME-ID/ha/summary
    headers:
      Authorization: Bearer dnk_...
    scan_interval: 300
    sensor:
      - name: Chores waiting for review
        value_template: "{{ value_json.waiting_for_review }}"
      - name: Ava points
        value_template: "{{ (value_json.kids | selectattr('name', 'eq', 'Ava') | first).balance }}"
```

Tokens can read but never change anything.

## API

Den Duty has a public API at `/api/v1` for your own apps, dashboards, scripts and AI assistants: kids, chores and their daily status, routines, the review queue, approving and rejecting, points and goals, the rewards shop, family goals, allowance jars, time-outs, parents' reminders, shared lists, the family calendar, Parent Duty, the weekly archive and events. Make a token in **Settings → Home Assistant, automations and the API** and send it as `Authorization: Bearer dnk_…`. Read tokens can call the GET endpoints; control tokens can call all of them, and whatever they do is credited to the token by name. Doctors, Helpdesk and AI stay out of the API.

- `GET /api/v1/me` tells a token its home id, so nothing needs pasting.
- Send an `Idempotency-Key` header with a change to make a retry safe: the same key gets the first answer back for a day instead of paying points twice.
- `GET /homes/{id}/events?after={last id}` walks forward through the activity log; `X-More-Events: true` means poll again.
- The same endpoints are MCP tools at `/api/v1/mcp` ([AI assistants](docs/ai-assistants.md)).

The reference is at `/api-docs` on your server (the OpenAPI file is `/api/v1/openapi.json`, with an `operationId` and typed fields for every endpoint).

<a href="docs/screenshots/parents/api-docs.png"><img src="docs/screenshots/parents/api-docs.png" width="420" alt="The API reference page"></a>

```bash
curl -H "Authorization: Bearer $DEN_DUTY_TOKEN" http://YOUR-SERVER:8080/api/v1/homes/YOUR-HOME-ID/instances?status=submitted
```

## Development

Requires Node.js 24 or newer.

```bash
npm install
npm run dev:server   # API on http://localhost:8080
npm run dev:web      # app on http://localhost:5173 (proxies /api)
npm test
npm run typecheck
```

| Folder | What's in it |
| --- | --- |
| `server/` | Fastify API using Node's built-in SQLite. TypeScript runs directly on Node 24, no build step. |
| `server/src/chores.ts` | The core loop: schedules → instances → review → ledger → goals. |
| `web/` | React + Vite app: parent screens and the family tablet screens. |
| `shared/` | Schedules, date math in the home's time zone, avatars, icons. Used by both. |
| `apps/launcher/` | The “pick your server” page used by the Android and Windows apps. |
| `apps/desktop/` | Electron wrapper for the Windows EXE. |
| `scripts/brand.mjs` | Draws the logo and renders every icon and the brand/ folder. |
| `brand/` | Logos, icons, wordmarks and character art, with a guide to which file goes where. |
| `docs/` | Home Assistant, single sign-on, Google sign-in and branding notes. |
| `unraid/` | Unraid Community Applications template. |


## Guides

- [Holiday mode](docs/holiday.md), with nice and naughty points
- [Home Assistant](docs/home-assistant.md) and [voice](docs/voice.md)
- [AI assistants (MCP)](docs/ai-assistants.md)
- [Calendar sync](docs/calendar-sync.md)
- [Screen-time bank](docs/screen-time.md)
- [Read-aloud voices](docs/read-aloud.md)
- [BookBandit link](docs/bookbandit.md)
- [Google sign-in](docs/google-sign-in.md) and [single sign-on](docs/single-sign-on.md)
- [Release notes](docs/releases/)

## Privacy

Everything stays on your server. Nothing is sent anywhere unless you turn something on: Google or OIDC sign-in, calendar feeds you add (the server fetches them), a Home Assistant webhook, or AI ideas. With AI ideas on, asking for ideas sends your points name, a typical week's points, existing goal or chore titles and what you type to Anthropic, never kids' names. The daily den message sends only a kid's age and the date. The API key is stored encrypted.

## License

MIT
