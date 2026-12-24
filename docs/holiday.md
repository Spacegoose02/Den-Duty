# Holiday mode 🎄

A seasonal layer for kid boards and the family wall, after [Nordpol Card](https://github.com/DKAnord/nordpol-card)
(MIT, see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)). It's **off** until a parent turns it on in
**Settings → 🎄 Holiday → Holiday mode**:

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
- **Naughty list cutoff**: Settings → 🎄 Holiday → Holiday mode → Nice list → **Naughty list below** (35 by default; 0 turns the
  naughty list off). A kid under the cutoff gets a red **😈 Naughty** badge, a "Naughty list" card title and a 😈 pin on
  the meter; everyone else gets a green **😇 Nice** badge. A thin line on each meter marks the cutoff, and the family
  wall says "Naughty list" too.
- **Locked cams**: a kid under the cutoff sees **🔒 North Pole cams** on their board, with how many nice points it
  takes to open them again.

| | |
| :---: | :---: |
| <img src="screenshots/holiday/family-nice-list.png" width="380" alt="Family nice list card"><br>Family nice list | <img src="screenshots/holiday/naughty-points.png" width="300" alt="Taking naughty points off the meter"><br>Giving naughty points |
| <img src="screenshots/holiday/naughty-list.png" width="380" alt="A kid on the naughty list"><br>On the naughty list | <img src="screenshots/holiday/cams-locked.png" width="380" alt="North Pole cams locked"><br>Cams locked |

## 📺 Santa TV

The sleigh tracker as a live TV channel, for [BingeBandit](https://github.com/Spacegoose02/BingeBandit), Plex, Jellyfin,
VLC or any app that takes an M3U playlist. Set it up in **Settings → 🎄 Holiday → 📺 Santa TV**.

- **What's on**: laid out like a North Pole live-cam broadcast. A big **camera window** follows Santa city by city on
  a close-up map (with a LIVE tag, the North Pole's weather, and his altitude and speed), and plays the clips. Beside
  it, the **Santa radar** (the whole world, with the path flown and Santa's blip) and **Where is Santa now** (where he
  is, the next stop, the sleigh's status and the last stop). Along the bottom: a **countdown** (to takeoff, then to
  your place) in days, hours, minutes and seconds, **cookies** (baked for Santa, then eaten), **presents** (loaded on
  the sleigh, then delivered, with a bar), and the crawl of elf news and the places he just visited. Before the big
  night the sleigh waits at the North Pole while the workshop jobs (presents wrapped, wish lists read… and the nice
  list checked twice) take turns as its status, and (unless you turn it off) **practice flights** at the real
  night's pace, marked "Practice flight" on screen. Every five minutes it drops in on a different stop along the
  route (in flying order, home always among them, a different set each hour), with five minutes of countdown on
  the hour. Afterwards: "See you next year".
- **Elf News**: add your own lines to the crawl (up to 20, shown with the elves' news) and pick how fast it moves:
  slow, normal or fast. The crawl slides on every frame, so it glides rather than jumping.
- **Clip breaks**: every so often (45 seconds of tracker by default) a clip plays in the camera window for 10 to 15
  seconds (12 by default), as "CAM 07 · <its name>", while the radar and the counters carry on around it. Paste a **YouTube link** (a video, or a **live
  stream**) or a link to a video file, and give it a name. Each break shows the next stretch of a long video. A live
  stream is tuned in to at each break instead of saved.
- **Before and on Christmas Eve**: the clips come in two lists. **Before Christmas Eve** clips play during the
  countdown and the practice flights; **On Christmas Eve** clips play only while Santa is really out. A clip can be
  moved to the other list, or set to play both times.
- **City clips**: give a clip a city ("New York") and it plays when Santa lands in a place with that name, marked
  "Now in New York". It plays once per place each night (and on each practice drop-in there).
- **Upload your own videos**: each list has an **Upload a video** button, for a video on your phone or computer
  (.mp4, .m4v, .mkv, .webm, .mov, .avi or .ts, up to 500 MB). It's kept on your server and plays like any other clip,
  with the name and city you typed. Remove the clip and the video is deleted.
- **Drop-in clips**: video files put in `santa-tv/clips` in Den Duty's data folder (`/data/santa-tv/clips` in Docker)
  join the breaks too, named after the file.
- **Weather breaks from Weather Scout**: when your [Weather Scout](https://github.com/Spacegoose02/weather-scout) server
  is linked (Settings → Apps → 🌦️ Weather Scout), every third break (you pick) cuts over to Weather Scout's own live
  channel for 20 seconds: **Rocky's Christmas** by default, or any of its other looks. Its forecast, radar and Rocky's
  Corner stay in view, with a small Santa TV tag over it saying where Santa is. With no clips set, every break is a
  weather break. The crawl also gets the weather at home ("Weather Scout in Salem, VA: 28°F and light snow. Perfect
  sleigh weather!"). Santa TV uses the same app key as the weather card; Weather Scout needs its channel on (it is by
  default) and counts this as one of its streams (`CHANNEL_MAX_STREAMS`).
- **Sound**: a radio stream plays the whole time and clips are silent. For a SUB/WAVE station use its Icecast port,
  `http://<server>:7702/stream.mp3` (or the station's public address with `/stream.mp3` on the end). If the station is
  private, put the listener login in the link: `http://name:password@<server>:7702/stream.mp3`. Any MP3 or AAC internet
  radio works. The radio is played separately from the picture, so if it drops the channel carries on without sound,
  shows the reason in settings and tries the radio again every 30 seconds.

### Adding it to BingeBandit

Copy the **M3U** and **guide** links from the card. In BingeBandit open **Server → Live TV**, add a source with the M3U
link as the playlist and the guide link as the XMLTV guide. Santa TV shows up in the **Holiday** group. Use an address
the TV app can reach: the links use the address you opened Den Duty at, or `PUBLIC_URL` when it's set. Anyone with the
link can watch, so **Make a new link** if it gets out.

### How it works

Den Duty draws the channel itself (SVG, turned into pictures with resvg) at 1280×720, and ffmpeg encodes it with the
radio into a rolling HLS stream (`/api/santa-tv/<link>/live.m3u8`, two-second pieces). It only runs while someone is
watching and stops a minute after the last viewer. Clips are fetched once with yt-dlp (720p at most, video only) into
`santa-tv/cache` in the data folder. The Docker image includes ffmpeg, yt-dlp and the DejaVu font; other installs need
ffmpeg and ffprobe on the PATH, and yt-dlp for YouTube links. While it plays it takes about a quarter of a CPU core
for the drawing and a quarter for the encoding.

| | |
| :---: | :---: |
| <img src="screenshots/holiday/santa-tv-live.png" width="380" alt="Santa TV following the sleigh"><br>On the big night | <img src="screenshots/holiday/santa-tv-clip.png" width="380" alt="A clip break on Santa TV"><br>A clip break (with a test clip) |
| <img src="screenshots/holiday/santa-tv-countdown.png" width="380" alt="Santa TV before the big night"><br>Before the big night | <img src="screenshots/holiday/santa-tv-settings.png" width="380" alt="Santa TV settings"><br>Settings |
| <img src="screenshots/holiday/santa-tv-weather.png" width="380" alt="A weather break from Weather Scout's Rocky's Christmas channel"><br>A weather break (Weather Scout's Rocky's Christmas) | |

## The cam videos

The scenes are AI-generated clips that Nordpol Card's author shares for personal family dashboards. They are **not**
in this repository. Pick one in Settings:

- **Stream the scenes** (default): the tablet plays them from Nordpol Card's GitHub release, so the tablet needs internet.
- **My own copies**: download the clips from the
  [Nordpol Card release](https://github.com/DKAnord/nordpol-card/releases/tag/v2.1.0), put `cam1_morning.mp4` …
  `cam4_evening.mp4` in a `holiday-cams` folder inside Den Duty's data folder (`/data/holiday-cams` in Docker), restart
  Den Duty, and leave the address as `/holiday-cams`. Or point it at any web address that serves the same file names.
- **No cams**.
