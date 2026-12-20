# Holiday mode 🎄

A seasonal layer for kid boards and the family wall, after [Nordpol Card](https://github.com/DKAnord/nordpol-card)
(MIT, see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)). It's **off** until a parent turns it on in
**Settings → Home → Holiday mode**:

- **Off** (the default), **On now**, or **On between dates** (for example Dec 1 to Jan 1). With dates it turns itself
  on on the start date and off after the end date, in the home's time zone.

## What kids see

- **Countdown with snow** to the big day (Christmas morning at 7:00 by default; title, day and time are yours).
  Picture-board kids see sleeps as moons instead of hours and minutes. Snow stays still for devices set to reduce motion.
- **Elf of the day**: one of 30 elves for each day of December, with a joke (tap for the answer) and a small kind task
  ("Help set the table"). Before December a trial elf fills in. Tapping **🧝 I did it!** waits for a grown-up on the
  parent home (unless you untick "A grown-up checks it first"), then pays the task's points (5 by default) through the
  ledger as a bonus. Once a day per kid.
- **Nice list meter**: read from the points ledger, nothing new to track. Chores done over the last two weeks make most
  of it; bonus chores, quick rewards and elf tasks push it up; penalties pull it down a little. The **elf log** is the
  latest ledger lines. The wall shows each kid's score.
- **🛷 Where is Santa?**: on the night before the big day, Santa flies east to west across a world map, visiting
  about 290 places (Christmas countries, every US state, Canada's provinces), each one around the same local time as
  yours. He lands at your place at the time you set (2:00 AM by default), stops a moment at every place, and the map
  names each city and state as he goes. Before that, the workshop status fills up and the elves post news.
  Hold the title, or tap **✈️ Test flight**, to fly the whole night in a minute. Set your place in Settings (or tap
  **Use this device's location**); without one the sleigh lands somewhere on your time zone line.
- **📹 North Pole cams**: four looping scenes (reindeer paddock, toy workshop, mailroom, bakery) that change with the
  morning, day and evening, with a REC dot and a live clock. A cam that can't play shows static and "SIGNAL LOST".

The family wall shows the countdown next to the cams, and the sleigh takes over on the big night.

| | |
| :---: | :---: |
| <img src="screenshots/holiday/wall.png" width="380" alt="Family wall with the countdown and cams"><br>Family wall | <img src="screenshots/holiday/kid-board.png" width="380" alt="A kid's board in holiday mode"><br>Kid board with the elf of the day |
| <img src="screenshots/holiday/sleigh.png" width="380" alt="Sleigh tracker"><br>Where is Santa? | <img src="screenshots/holiday/cams.png" width="380" alt="North Pole cams"><br>North Pole cams |

## Nice and naughty points

Grown-ups can nudge the nice meter by hand, on top of what the ledger already says.

- **😈 Naughty points**: tap 😈 on a kid's Nice list card, or on the family **Nice list** card on the parent home, pick
  1 to 10 and add a reason if you like. The reason shows in the kid's 📜 Elf log. They lower only the nice meter: the
  kid's points balance, allowance and stats don't change.
- **😇 Nice points**: the same the other way, +1 to +10, lifting the meter for two weeks.
- **Taking one back**: tap ✕ next to it in the family Elf log.
- **Naughty list cutoff**: Settings → Holiday mode → Nice list → **Naughty list below** (35 by default; 0 turns the
  naughty list off). A kid under the cutoff gets a red **😈 Naughty** badge, a "Naughty list" card title and a 😈 pin on
  the meter; everyone else gets a green **😇 Nice** badge. A thin line on each meter marks the cutoff, and the family
  wall says "Naughty list" too.
- **Locked cams**: a kid under the cutoff sees **🔒 North Pole cams** on their board, with how many nice points it
  takes to open them again.

| | |
| :---: | :---: |
| <img src="screenshots/holiday/family-nice-list.png" width="380" alt="Family nice list card"><br>Family nice list | <img src="screenshots/holiday/naughty-points.png" width="300" alt="Taking naughty points off the meter"><br>Giving naughty points |
| <img src="screenshots/holiday/naughty-list.png" width="380" alt="A kid on the naughty list"><br>On the naughty list | <img src="screenshots/holiday/cams-locked.png" width="380" alt="North Pole cams locked"><br>Cams locked |

## The cam videos

The scenes are AI-generated clips that Nordpol Card's author shares for personal family dashboards. They are **not**
in this repository. Pick one in Settings:

- **Stream the scenes** (default): the tablet plays them from Nordpol Card's GitHub release, so the tablet needs internet.
- **My own copies**: download the clips from the
  [Nordpol Card release](https://github.com/DKAnord/nordpol-card/releases/tag/v2.1.0), put `cam1_morning.mp4` …
  `cam4_evening.mp4` in a `holiday-cams` folder inside Den Duty's data folder (`/data/holiday-cams` in Docker), restart
  Den Duty, and leave the address as `/holiday-cams`. Or point it at any web address that serves the same file names.
- **No cams**.
