# What to wear — v1.0 product spec

27 Oct 2026 · Bradley Gladden · updated 7 Nov 2026

**Changes since 27 Oct 2026** (agreed 31 Oct 2026)

- Day, start time, distance, effort and the new duration are all required before an outfit is shown. The outfit is always for the chosen day and time, never "right now".
- New **Duration** input after Distance, used to warn about weather changes during the session.
- Plan a session greets you by name: "Hello Bradley".
- The greeting ends with an exclamation mark: "Hello Bradley!" (agreed later on 31 Oct 2026).
- Wind is shown in km/h, not mph. The 25 mph gust threshold becomes 40 km/h.
- Sun cream and sunglasses added to the Accessories card.
- Feedback is three buttons: Too hot / Perfect / Too cold. "Way off" is removed.
- You can search for a town instead of using your location, e.g. to plan a session somewhere you aren't yet. The town you pick is remembered until you switch back to "Use my current location" (agreed later on 31 Oct 2026).
- The dressing temperature is rounded to the nearest whole degree (halves round up, so 10.5 becomes 11), and the outfit uses that rounded number, so it always matches the number on screen (agreed later on 31 Oct 2026).
- "Not overcast" for sun cream means cloud cover under 50%; 50% or more counts as overcast (agreed later on 31 Oct 2026).
- **C1 (agreed 6 Nov 2026):** running and cycling each remember their own distance. Switching activity shows the last distance you entered for that activity, instead of keeping the same number. The first time, running starts at 5 km and cycling at 20 km. The distances are kept on the phone between visits.
- **B1 (agreed 6 Nov 2026):** every release has a version number (e.g. 2026.11.06.1), shown in small text at the bottom of Settings as "Version 2026.11.06.1". Each release makes the phone load fresh files, and nothing saved on the phone is lost.
- **B2 (agreed 6 Nov 2026, a follow-up to B1):** when you open the app, or come back to it, it checks whether a newer release is live and, if so, loads it straight away. It never does this while you're looking at Your outfit or Settings, and with no signal it carries on with the version already on the phone.
- **C2 (agreed 6 Nov 2026):** duration is estimated from your own usual pace instead of a fixed one. "Your usual pace" (running pace in min/km, default 6:00; cycling speed in km/h, default 25) is asked on Getting to know you, pre-filled with the defaults, and can be changed in Settings. Plan a session pre-fills the duration from the distance and that pace and says how, e.g. "Estimated from your usual pace of 5:50/km. Change it if you like." The duration stays editable, and a number you type yourself is kept.
- **Trial (agreed 7 Nov 2026):** after v1.0, the app is trialled by a small group of friends (up to 10, most likely about 5) using the shareable link. Three small changes come first: a way to send your ratings back (T1), installing on Android and a first-visit "add to home screen" hint (T2), and an "About this app" note in Settings saying what happens to your data (T3). See "Trial with a small group" below. No accounts, no app store and still £0.
- **C3 (agreed 13 Nov 2026):** clearer words about how ratings change later outfits, because people didn't understand it. Only the words change, not how learning works. After Too hot or Too cold, the thank-you says what will happen and why the kit may not change yet, e.g. "Thanks! Next time we'll dress you 0.5° warmer for runs. Small nudges add up: your kit changes once they cross one of your rules of thumb." (no specific rule is named, as rules can be edited). Perfect and reaching the limit keep their own messages in the same plain style. The breakdown says "From your previous feedback: 0.5° warmer" / "0.5° lighter", or "From your previous feedback: no change yet", instead of "Learned −0.5°". Settings adds a short "How learning works" note under what the app has learned. Follow-up agreed later on 13 Nov 2026: the breakdown says "From your previous feedback" instead of "From your ratings", and the "What the app has learned" heading in Settings is shown in white bold, as clear as "How learning works", so it isn't missed. Later on 13 Nov 2026 it became accent purple (#C4A7FF) bold, as a key feature and a halfway marker on the page, then the same size as "Running" below it, with a purple line under it reaching halfway across the page.
- **C4 (agreed 13 Nov 2026):** a History screen, opened from a "History" link beside the "Plan a session" title, lists every session you've rated, newest first, written like a diary: the day and start time ("Sat 14 Nov · 07:00", with the year if it isn't this year), "You ran 10 km easy" (or "You rode"), the weather it was dressed for ("Weather: 10°C, felt like 8°C · Cloudy · wind 12 km/h, gusts 25 · rain 10%": at the start time, with the worst gusts and rain chance during the session, as the outfit used them; added 21 Nov 2026), "You wore: …" (the outfit worked out again from what was saved with the rating) and "It felt: Perfect". With nothing rated yet it says so. It only reads the saved ratings, so nothing saved changes. Like Your outfit and Settings, a new release never reloads the app while History is open.
- **C5 (agreed 14 Nov 2026):** daylight and sunglasses use the exact sunrise and sunset. On Sat 14 Nov a run started at 07:15, the sun rose at 07:17 into bright sun, and no sunglasses were suggested, because only the start hour was checked. The forecast now also asks Open-Meteo for each day's `sunrise` and `sunset`, so daylight is known to the minute (a 07:15 start before a 07:17 sunrise is dark). Sunglasses are suggested when any hour of the session is sunny (daylight and cloud cover 30% or less), not just the start. The lights notes give the exact times: "Dark at 07:15, light from 07:17: take lights." and "Dark from 16:10 (sunset): take lights.". Sun cream still goes by the start. Ratings saved before this change still show their outfit as it was. If a forecast comes without sunrise and sunset, the hourly `is_day` is used as before.
- **C6 (agreed 21 Nov 2026):** sunglasses go by real sunshine, and sun cream by the UV index. Testing a Sun 22 Nov 07:20 session in Dubai gave no sunglasses on a clear, sunny morning: Open-Meteo counted thin high cloud as 60% cloud cover, which barely dims the sun. The forecast now also asks for `sunshine_duration` (seconds of sunshine in the hour before each hour) and `uv_index`. Sunglasses are suggested when any hour of the session has 30 minutes of sunshine or more, whatever the cloud cover says. Sun cream is suggested when the UV index reaches 3 or more ("moderate", when sun protection is advised) during the session, instead of temperature and cloud at the start, so an early-morning start with a low sun gets none and a cool, bright midday does. The Sky reading still goes by cloud cover. If the forecast has no sunshine or UV, the C5 rules are used, and ratings saved earlier still show their outfit as it was.
- **C7 (agreed 21 Nov 2026):** the Sky reading goes by real sunshine, so it matches the sunglasses. Testing the Dubai session (Sun 22 Nov, 07:20), the outfit said Sunglasses but Sky said "Cloudy", because Sky still went by cloud cover. In daylight, Sky now says Sunny when the sun shines for 30 minutes or more of the hour (Open-Meteo's `sunshine_duration` counts the hour before, so the next hour's figure is used), and Cloudy otherwise, whatever the cloud cover says. At night, without sunshine in the forecast, or for ratings saved before C7, it goes by cloud cover as before (Clear / Cloudy / Sunny). History shows the sky the same way.
- **C8 (agreed 28 Nov 2026; first listed as C7):** after rating an outfit there was no clear way to start again. Once a session is rated, Your outfit shows a "Plan your next activity" button under the thank-you, which goes back to Plan a session (the same as the back arrow). It also shows when you reopen an outfit you've already rated.
- Where the mockups disagree with this spec (mph, four feedback buttons, no greeting, no duration), this spec wins.

## Overview

What to wear tells a runner or cyclist exactly what to put on for a session up to 5 days ahead, based on the forecast where they are, and learns from how each outfit felt.

- **Problem:** London weather makes kit choice a guess. Too many layers and you overheat; too few and the first 20 minutes are miserable.
- **Objective:** one clear outfit recommendation in under 30 seconds, which gets more accurate the more you use it.
- **Audience:** v1.0 is a personal app for one user (me), running and cycling in London. Other runners and cyclists are a later possibility, not a v1.0 goal. After v1.0, a small group of friends trial it through the shareable link (see "Trial with a small group").
- **Learning goal:** build it with Claude as a first vibe-coding project, understanding each step well enough to explain it.

**Success for v1.0:** installed on my iPhone by Sun 22 Nov 2026, used before real runs and rides, and rated "Perfect" on most sessions after two weeks of feedback.

## Scope

v1.0 covers one person, two activities and manual inputs; anything needing accounts, other apps or paid services waits.

| In v1.0 | Later (v1.1+) |
| --- | --- |
| Running and cycling | Other activities (walking, hiking) |
| "Getting to know you" profile, saved on the phone | Login, accounts, syncing between devices |
| Location from the phone's GPS, or a town you search for | A list of saved locations, route-based forecasts |
| Forecast from Open-Meteo, up to 5 days ahead | Met Office or Apple WeatherKit as a second source |
| Effort chosen manually: Hard / Medium / Easy | Heart rate and workouts from Apple Health, Strava or Garmin |
| Outfit from fixed rules, with short notes when they apply | AI-written summary from Claude (costs per use) |
| Feedback that tunes future recommendations | Reminders, widgets, Apple Watch |
| Home-screen web app on the iPhone, hosted free on GitHub Pages | Native Swift app (needs a personal Mac) |

## User flow and screens

Four quick inputs lead to the outfit; the rating after each session moves the learned offset that every later recommendation uses.

Flow: Profile (first launch only) → Activity (running or cycling) → Day and time (up to 5 days ahead) → Distance, duration and effort → Forecast (GPS + Open-Meteo) → Outfit (from the dressing temperature) → Rate it after the session → Learned offset updated → used in every future recommendation.

Screens in v1.0 (mockups in docs/mockups/):

| Screen | Mockup | Contents |
| --- | --- | --- |
| Getting to know you (first launch) | main.png | Logo + tagline, name, runs hot / neutral / runs cold, your usual pace, units, "Let's go" |
| Plan a session | plan.png | Logo + tagline and settings cog, "Hello Bradley!" greeting, History link, activity, day (today + 5), start time, distance, duration, effort, "What should I wear?" |
| Your outfit | outfit.png | Dressing temperature and its breakdown, six weather readings, three outfit cards, notes that apply, three feedback buttons |
| History | none | Every rated session, newest first, written like a diary (see C4 above) |
| Settings | settings.png | Profile, your usual pace, learned offsets with Reset, rules of thumb (running / cycling tabs), version label at the bottom |

## Inputs

The profile is set once on first launch and editable in Settings; the session inputs are asked every time, are all required, and take under 30 seconds.

**Profile ("Getting to know you")**

| Field | Options | Used for |
| --- | --- | --- |
| Name | Free text | Greeting: "Hello Bradley!" at the top of Plan a session |
| Do you run hot or cold? | Runs hot / Neutral / Runs cold | Shifts every recommendation warmer or cooler |
| Your usual pace | Running pace in min/km (default 6:00, changed 5 seconds at a time, from 3:00 to 15:00); cycling speed in km/h (default 25, changed 1 km/h at a time, from 5 to 60). Pre-filled with the defaults | Estimating the duration on Plan a session |
| Your rules of thumb | Edit the starting thresholds (see Outfit rules) | Your own starting logic |
| Units | °C, km/h, km (default) | Display only |

**Each session**

| Field | Options | Rule |
| --- | --- | --- |
| Activity | Running / Cycling | Picks the clothing set and rules |
| Day | Today up to 5 days ahead | Later days are greyed out |
| Time | Hour picker | Forecast is read for that hour (e.g. 07:00 tomorrow, not the weather now) |
| Distance | km, remembered separately for running and cycling: switching activity shows the last distance entered for it (first time: running 5 km, cycling 20 km) | Longer sessions dress lighter, as you warm up on the way (see Outfit rules) |
| Duration | Minutes, pre-filled from distance and your usual pace (running: distance × pace; cycling: distance ÷ speed), with a line saying so, e.g. "Estimated from your usual pace of 5:50/km. Change it if you like." Editable: a number you type yourself is kept when the distance, activity or pace changes; emptying the box goes back to the estimate | Sets the weather window: every forecast hour from start to finish is checked for changes (see Output). Does not change the dressing temperature |
| Effort | Hard (170+ bpm) / Medium (140–170) / Easy (110–140) | Harder effort means you dress lighter |

## Weather data

One free call to Open-Meteo's hourly forecast for the phone's GPS position returns all six measures; no sign-up or API key is needed.

| Measure | Open-Meteo hourly field | Shown as | Used for |
| --- | --- | --- | --- |
| Temperature | `temperature_2m` | °C | Shown |
| Feels like | `apparent_temperature` | °C | **Main input:** already includes wind and humidity |
| Gust / wind | `wind_speed_10m`, `wind_gusts_10m` | km/h | Gilet trigger, gusty note |
| Rain % | `precipitation_probability` | % | Note at 50% or more; cycling waterproof |
| Sun | `cloud_cover`, `is_day`, `sunshine_duration`, `uv_index`, daily `sunrise` and `sunset` | In daylight, Sunny with 30 minutes or more of sunshine in the hour, otherwise Cloudy (C7); at night or without sunshine figures, Sunny or Clear at cloud 30% or less, otherwise Cloudy / dark | Shown; dark adds a lights note with the exact sunrise or sunset; sun cream and sunglasses |
| Humidity | `relative_humidity_2m` | % | Shown |

- The app reads the hour nearest your chosen start time for the dressing temperature and the readings.
- It also reads every hour up to the end of the session (start + duration). Rain and gust notes, and the cycling waterproof, use the worst hour in that window.
- Wind is requested in km/h (`wind_speed_unit=kmh`).
- If GPS is refused or unavailable, it falls back to central London and says so. You can still search for a town instead.
- If the forecast can't load, it says so plainly and shows no outfit, rather than guessing.

Open-Meteo is free for non-commercial use; confirm field names against its docs at build time.

## Outfit rules

Every recommendation comes from one number, the dressing temperature, compared against the thresholds below. The thresholds are starting points; the feedback loop tunes them.

**Dressing temp = Feels like + Effort + Distance + Profile + Learned offset − Cycling chill**

| Adjustment | Value |
| --- | --- |
| Effort | Easy +0 °C · Medium +2 °C · Hard +4 °C |
| Distance (as a stand-in for time) | Running: under 3 km +0 · 3 to 7 km +1 · over 7 km +2 °C (capped). Cycling: under 8 km +0 · 8 to 20 km +1 · over 20 km +2 °C (capped) |
| Profile | Runs hot +2 °C · Neutral 0 · Runs cold −2 °C |
| Learned offset | Starts at 0, moved by feedback (see Feedback loop), separate for running and cycling |
| Cycling chill | 4 °C on the bike, to stand in for wind from riding speed; 0 for running |

The result is rounded to the nearest whole degree (halves round up), and that rounded number is what the thresholds below are compared against.

**Dress for the middle of the session, not the start.** Working muscles release 70 to 100% of their energy as heat, and the body stores most of it in the first 15 to 20 minutes, before sweating and skin blood flow catch up. Core temperature then levels off at a new, higher steady state after 30 to 45 minutes. Two rules follow:

1. **Time matters up to about 45 minutes, then stops adding.** The distance bands roughly match 20 and 45 minutes (easy running pace about 6 min/km, cycling about 25 km/h), and are capped beyond that.
2. **Intensity matters more than duration.** A near-maximal effort roughly doubles the rise in core temperature of a moderate one (+0.8 °C against +0.4 °C), which is why Effort carries the bigger adjustment.

So the app will sometimes deliberately recommend kit that feels chilly at the start.

**Running** (dressing temp, °C)

| Item | Rule |
| --- | --- |
| Upper body | 16+ Vest · 11 to 15 T-shirt · 6 to 10 Long sleeve · 5 or below Long sleeve + Gilet |
| Gilet (extra) | Also added when gusts are 40 km/h or more and dressing temp is below 12 |
| Lower body | 8+ Shorts · below 8 Tights |
| Headband (warm ears) | 4 to 8 |
| Hat | Below 4 (replaces headband) |
| Gloves | Below 7 |
| Rain | No kit change; the rain chance shows in the weather readings |
| Sun cream | UV index 3 or more in any hour of the session |
| Sunglasses | Any hour of the session with 30 minutes of sunshine or more |

**Cycling** (dressing temp, °C, after cycling chill)

| Item | Rule |
| --- | --- |
| Upper body | 18+ Short sleeve · 13 to 17 Short sleeve + Base layer · 8 to 12 Long sleeve + Base layer · 7 or below Long sleeve + Gilet |
| Waterproof jacket (extra) | Added when rain chance is 50% or more, whatever the temperature |
| Lower body | 12+ Shorts · below 12 Tights |
| Buff | Below 8 |
| Gloves | Below 10 |
| Sun cream | UV index 3 or more in any hour of the session |
| Sunglasses | Any hour of the session with 30 minutes of sunshine or more |

Neither sun item uses the dressing temperature. If the forecast has no UV index, sun cream falls back to 16 °C or more, in daylight, and not overcast (cloud cover under 50%) at the start; with no sunshine figures, sunglasses fall back to daylight with cloud cover 30% or less. Both sun items go in the Accessories card.

**Worked example:** easy 8 km run, feels like 6 °C, neutral profile, no learned offset → 6 + 0 + 2 + 0 + 0 = 8 °C → long sleeve, shorts, headband.

## Output

The result screen shows the dressing temperature and how it was worked out, the six weather readings, and three outfit cards (Upper body, Lower body, Accessories). There is no separate written summary, so each fact appears once.

Short notes appear below the cards only when they apply: rain 50% or more ("rain likely"), gusts 40 km/h or more ("gusty"), or dark at the chosen time ("take lights"). When distance or effort has made the outfit lighter, a note says so: "You'll start a little chilly, but you'll warm up as you go."

Weather-change notes use the duration and appear only when something changes during the session, for example "Rain likely from 07:30", "About 4° colder by the end" (feels like changes by 3 °C or more), "Dark at 07:15, light from 07:17: take lights" or "Dark from 16:10 (sunset): take lights" (daylight is worked out from the exact sunrise and sunset).

## Feedback loop

After each session you rate the outfit, and each rating nudges a learned offset by half a degree, so the app shifts towards you gradually rather than overreacting to one odd day.

| Rating | What it means | Change to learned offset |
| --- | --- | --- |
| Too hot | Overdressed | +0.5 °C (future outfits lighter) |
| Perfect | Outfit was right | No change |
| Too cold | Underdressed | −0.5 °C (future outfits warmer) |

- Separate offsets for running and cycling, since the two feel different.
- The offset is capped at ±5 °C, so one bad week can't wreck the rules.
- Settings shows the current offset in plain words ("You run about 1.5 °C warmer than average") with a reset button, and a short "How learning works" note: Too hot → future outfits 0.5° lighter. Perfect → no change. Too cold → future outfits 0.5° warmer. Running and cycling learn separately, up to 5° either way, and you can reset any time.
- After rating, the thank-you says what happens next, in plain words:
  - Too hot or Too cold: "Thanks! Next time we'll dress you 0.5° lighter (or warmer) for runs (or rides). Small nudges add up: your kit changes once they cross one of your rules of thumb." It never names a specific rule, because rules can be edited.
  - Perfect: "Thanks! Next time we'll dress you the same way for runs."
  - Already at the limit: "Thanks! That's saved, but we already dress you 5° lighter for runs, the most we go. You can reset it in Settings."
- The dressing temperature breakdown shows the offset in words, not as a plus or minus: "From your previous feedback: 0.5° lighter", "From your previous feedback: 1.5° warmer", or "From your previous feedback: no change yet".
- Every rating is saved with its forecast, effort, distance and duration, ready for smarter learning in v1.1.
- Feedback is asked on the result screen once the session has finished (start time + duration).
- Once rated, a "Plan your next activity" button under the thank-you goes back to Plan a session.

## Design

| Token | Value |
| --- | --- |
| Background | #0E0E12 |
| Card / input surface | #18181D, borders #26262D |
| Text | #F4F4F6, secondary #A6A6B0 |
| Accent (buttons, selected) | #7C3AED, hover #6D28D9 |
| Accent text / icons on dark | #C4A7FF |
| Selected tint | #231B36 |
| Font | Calibri, falling back to Carlito (free Google Font, same metrics) |
| Logo | assets/logo.png, with the tagline "Whatever the weather, get it right" |

Clean and minimal: sentence case, few borders, touch targets at least 44 px, phone width 390 px.

## Technical approach

A web app added to the iPhone's home screen, written by Claude Code in the cloud, stored on GitHub and hosted free on GitHub Pages, with everything personal kept on the phone and a running cost of £0.

| Part | Choice | Why |
| --- | --- | --- |
| Language and UI | HTML, CSS and JavaScript, one small web app | Runs in Safari on any iPhone; no Mac or Xcode needed |
| Code writing | Claude Code cloud sessions, from the Claude app | Writes, tests and commits the code; nothing installed on the work MacBook |
| Code storage | GitHub repository BJG-Code/what-to-wear | Save points to roll back to |
| Hosting | GitHub Pages (free) | Gives the app a web address; updates go live on each merge |
| On the iPhone | Safari, Add to Home Screen | Own icon, full screen, never expires |
| Location | Browser location permission | Phone's GPS |
| Weather | Open-Meteo, called from the browser | Free, no key |
| Storage | On the phone, in the browser's local storage | Profile, offsets and feedback log; no accounts |
| Font | Carlito (free, matches Calibri) | Same look on every device |

**Constraints**

- The work MacBook is used only for the Claude app; no developer tools are installed on it.
- A free GitHub account publishes Pages only from a public repository, so the code is public. It holds no personal data, which stays on the phone.
- Data saved on the phone lives in Safari's storage for that web address; removing the home-screen app or clearing website data wipes it.
- Forecasts are limited to 5 days ahead by design.
- No AI calls inside the app, so no usage costs.

## Trial with a small group

After v1.0, a few friends try the app through the shareable link before anything bigger, such as an app store download, is considered.

**Who and how long**

- Up to 10 people, most likely about 5, who run or cycle. iPhone first; Android also supported.
- Two weeks of real sessions each, ideally at least 3 rated sessions per person.
- Starts once v1.0 criterion 11 is ticked (due 15 Nov 2026) and T1 to T3 below are live. Aim: invites sent by Sun 22 Nov 2026, trial review by Sun 6 Dec 2026.

**How it works**

- Everyone uses the same link: https://bjg-code.github.io/what-to-wear/. There is no sign-up and no invite code; the link is public but only shared with the group.
- Each person's profile, pace, learned offsets and ratings stay on their own phone, so people never see or affect each other's data.
- Everyone gets each new release as soon as they open the app (B2), so every merge goes to the whole group. The automated checks must pass first, as always, and saved data must never be lost.
- Weather still comes from Open-Meteo for free; a handful of people stays far inside its free limits.
- Still £0: no accounts, no server, no app store.

**Changes before the trial**

| Change | What it does |
| --- | --- |
| T1. Send my ratings | A "Send my ratings" button in Settings opens the phone's share sheet (Messages, WhatsApp, email…) with a plain-text summary: hot / neutral / cold, usual pace, learned offsets, and each rating with its date, activity, forecast, effort, distance, duration and outfit. Nothing is sent unless the person taps it, and it never includes their name unless they add it. If sharing isn't available, the summary is copied so it can be pasted. No email address is written into the app, as the code is public. |
| T2. Install on Android, and a first-visit hint | The app gets the small description file Android needs to install it with its own icon, name and colours. When the site is opened in the browser rather than from the home screen, a short hint explains how to add it (Safari: Share, then Add to Home Screen; Chrome: menu, then Add to Home screen or Install app). It can be closed and doesn't come back. |
| T3. About this app | A short "About this app" part of Settings: what the app does, that it's a trial, that everything stays on your phone (and deleting the home-screen app or clearing website data wipes it), that the forecast comes from Open-Meteo using your location, and how to send feedback (T1). |

**What Bradley does (no code)**

- Picks the group and sends each person the link with a short message: how to add it to the home screen, to rate every session after it's finished, and to tap "Send my ratings" at the end of the two weeks.
- Optionally asks three questions at the end: was the outfit right most of the time, was anything confusing, would you keep using it.

**Trial success:** most people still using it after two weeks, and most ratings "Perfect" by the second week. The review decides whether to move to an app store download (in "Later" under Scope), stay as a shareable link, or change the rules first.

**Not in the trial:** accounts, syncing, an app store download, collecting data automatically, and a server of any kind.

## Acceptance criteria

v1.0 is done when every box below is ticked on my own iPhone.

- [x] First launch shows "Getting to know you"; the profile survives closing and re-opening the app
- [x] Day picker allows today plus up to 5 days and nothing later
- [x] "What should I wear?" only works once day, time, distance, duration and effort are all set
- [x] Plan a session greets me by name
- [x] Forecast shown matches Open-Meteo for my location and chosen hour
- [x] Running and cycling give different outfits for the same weather
- [x] Each threshold in Outfit rules produces the item listed (checked at the boundaries, e.g. 7 and 8 °C)
- [x] Notes appear only when they apply, for both activities, including weather changes during the session
- [x] Each feedback rating moves the learned offset as specified, and Reset sets it to 0
- [x] With location refused or no signal, the app explains itself instead of crashing
- [x] Used before at least 3 runs and 2 rides, with feedback logged

v1.0 accepted 7 Nov 2026. Criterion 11 was carried to 15 Nov 2026 and ticked off 13 Nov 2026 (3 runs and 2 rides with feedback logged), so the trial changes T1 to T3 can start.

## References

- [How core temperature affects training](https://dupontfitness.ca/post/how-core-temperature-affects-training), Dupont 24/7 Fitness, March 2026
- [How does exercise affect body temperature?](https://www.polar.com/en/guide/how-does-exercise-affect-body-temperature), Polar
- [Exercise, performance and temperature control](https://pubmed.ncbi.nlm.nih.gov/3883461/), Fortney and Vroman, Sports Medicine, 1985
