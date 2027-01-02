# Shounki Cluster 1.3.6

A theme for one 2021 M4 (G82, manual, iDrive 7): the cluster and the head-up display in **Road**, **Sport** (M1) and
**Track** (M2), and a centre screen with thirteen widgets, each with a page of its own, a roll timer and the weather.
Tested on a computer with a stand-in for the car. **This version has not run in a car yet.** Do the first test parked.

## 2. Give the Store a place to read it from

**GitHub:** make a repository and put the *contents* of this folder in it, so that `mgu-repo.json` is on its front page.
In the car: MGU Store > **Sources > Add source**, type `your-name/shounki-cluster`, choose **Branch > main**. A private
repository also needs Settings > **Accounts** in the Store.

**Or a USB stick** (FAT32 or exFAT): make a folder `mgu-repo` on it and copy the whole `shounki-cluster` folder into that.

Either way the head unit builds the app itself. Do not install a package built on the Mac: it has no BMW SDK in it.

## 3. Install it: parked, outdoors or ventilated, parking brake on

1. In the MGU Store check **cluster-render** (0.9.0 or newer). For the phone's map, **Maps on cluster** (0.21.0 or newer) as well.
2. Uninstall any older version of this theme that had another name, and switch your other cluster themes Off or uninstall them. Two themes would fight over the panel. Keep the Store,
   cluster-render, Maps on cluster and the deploy tool.
3. In the Store: **Store > Shounki Cluster > Install** (from the source above). The build takes some minutes.
4. Restart the head unit if the Store asks for it.
5. Open **Shounki Cluster** on the centre screen, then **Theme** at the top. Engine on.

Updating: **Sources**, refresh, then **Update** on Shounki Cluster. Settings and roll times are kept.

## 4. Check while parked, before driving

- **Off** on the page brings BMW's cluster back. Try this first, twice.
- **HUD ON** switches the head-up display alone. Test the cluster first with it off, then switch it on.
- Open a door while standing: the theme stays and says **Door open** at the bottom. Unbuckle: BMW's belt light shows over the theme.
- **Play demo**: 12 s each of Road, Sport and Track.
- **Test grid**: photograph it from the driver's seat. It shows what your hood hides.
- Press M1, M2, then the button again to leave; press BC. Photograph **Theme > Details**.
- Compare speed, revs, fuel and oil temperature with BMW's cluster (Off) at idle, then on a slow drive with a passenger.

If the theme misbehaves: **Off** on the page, or uninstall it in the Store.

## The color

**Theme > Color** has the interior colors of the 2021 M4: Kyalami Orange, Silverstone, Yas Marina Blue, Black,
Fjord Blue, Fiona Red and Tartufo, and Ice White in Ivory White's place. The three-colour stripes stay blue, navy and red in all of them. It changes the cluster, the HUD and the centre screen at once. The car itself stays black with a Kyalami Orange interior.
Black is a graphite grey, since black would not show on a black screen. The redline and the shift light stay red; with
Fiona Red they are yellow. The colors are matched by eye, not from BMW's leather codes.

**Night Amber** turns everything warm, white included, for driving in the dark; only the map, the cover and the 3D car on the cluster keep their
colors. **Amber at night** (off at first) switches to it by itself while the car is in its night mode.

## The name and the symbols

- **Theme > Name**: Shounki, BBC Built, Shergill or none, in three letterings (Standard, Brush, Sliced), or M and M4 in slanted outlined letters of the
  theme's own. The start's animation shows the same one.
- **Theme > Symbols**: one for the cluster's top left, one for its bottom left and one for the head-up display: Khanda, Ik Onkar,
  Aad Chand, Ashtbhuj, the S in three colours or as an outline, the name as an outline, your own logo, or nothing. On the HUD it goes while the phone's map is there.
- **M1, M2 gauges** takes the right side of Sport and Track away.
- **Stripe** (bottom right on Theme) takes the three-colour stripe on Sport's and Track's Simplified page away.
- A widget's name shows in a box for two seconds when you change to it. *All settings > Show a widget's name* turns that off.

## Your own logo

1. Save the picture as `logo.png` or `logo.jpg`: at most 3 MB and about 2000 x 2000. A PNG with a clear background is best; a plain
   black background is made clear. HEIC, the iPhone's own kind, is not read.
2. Copy it to a USB stick (FAT32 or exFAT), in its main folder and not in another one.
3. Park, plug the stick in, open **Theme > Symbols** and tap **Load from USB**.
4. Tap **My logo** for the top left, the bottom left or the head-up display. The stick can go.

The picture stays in the head unit, also through updates of the theme; uninstalling removes it. To change it, load another one the same way.
Simple shapes read best: it is about 120 pixels wide on the cluster and smaller on the HUD.

## The start

- When the car wakes up the theme comes with an animation of about two and a half seconds: the name, the gauges, the revs to 8 and back. It
  plays once, only while the car stands, and ends at once when it moves. **Theme > Startup On / Off** (On plays it once to look at).
- The cluster and BMW's own screen start before any app can; the theme follows as soon as the head unit has started it. *Theme > Details >
  Startup* says how long each step took.
- Every look comes back with the widget it was left on.

## The shift lights

- **Theme > Shift lights**: Top (over the two top lines), Middle (in the gap between them) or Off. **Shift light style**: Bar or Block.
- They fill from the outside in: yellow from 6,200 rpm, full at 6,500, a red tip at 6,650, all red at 6,800, flashing from 7,100.
- **Theme > Boxes**: what the second and the third box at the bottom of the cluster show, each for Road, Sport and Track. The first says RWD (DSC OFF while it is off), the last the look.
- **Low fuel**: from 15 miles of range on, the redline comes down to 4,500 rpm, the shift lights with it, and a notice says so for ten seconds. Back to normal over 30 miles. BMW's own messages about little fuel show as a notice in the theme too; engine and fuel system faults still bring BMW's display.
- **Cold engine**: the redline goes by the oil, 5,000 rpm at freezing, 5,500 at 59 °F, 6,200 at 104 °F, 7,200 from 167 °F on. Both are estimates: the car's own limit is not sent to the head unit as far as is known.
- **37 °F and under**: a notice in the theme for ten seconds, and the temperature in amber, instead of BMW's own display. Every other warning still brings BMW's display.
- **If the cluster drops out** while the theme is on it, the theme switches itself off, cluster and head-up display, and stays off until you switch it on under Theme. Park first. Theme > Details > Dropouts says when.

## The Trip page and the 3D car

- Trip shows the car in 3D from behind, average mpg above it, and miles below. **BC** goes through four periods there: since the factory
  (with the odometer at which the tank is empty), since the reset, individual, since the last refuelling. With the steering wheel menu it
  stays on the page; without it the fourth press goes on to the next page. *Since refuel* counts from the first refuelling the theme sees,
  by the fuel gauge, with an average after about 10 miles. An average the car does not send stays `--`. Parked, the car
  turns once when the page opens; while driving it stands still.
- **Holding BC** (about two seconds) resets the trip shown; the car resets its own trip average on that press as well. On the G page BC
  goes from this drive's highest to the all-time highest, and holding it resets the one shown.
- It loads the first time Trip is opened (a second or two). If the cluster refuses it, a still picture of the car takes its
  place. *All settings > 3D car on the Trip page* turns it off.
- **Simplified**, the last page, has only the speed and the gear between the blocks: in Road with the name on top, in Sport
  and Track with a speed scale of its own.
- **Map** in Road fills everything between the two bands; the speed, the gear, fuel and oil sit on top of it. It is the phone's
  map (Maps on cluster). In Sport and Track it fills the whole blue field, with a blue tint
  and the gear and speed on it.

## The live map and the speed limit

- The phone's own map (Apple Maps, Google Maps or Waze over CarPlay) shows on the cluster's Map page, in the centre screen's
  Navigation tile and page, and on the head-up display. All three come from **Maps on cluster 0.21.0 or newer**; without it
  the tile shows the next turn as an arrow.
- For the head-up display, set **Show on: Cluster and HUD (experimental)** in the Maps on cluster app, and its size and place
  there. It shows while the HUD's page is Map.
- **BMW's own map**: without the phone's map, or while BMW's navigation runs a route, the Map page opens a window in the
  middle onto the map BMW draws under the theme. In the car's settings set *Instrument cluster > Central display area* to
  **Map view**. It has the shape of the tachs and stops where BMW's
  own dials begin; a cutout covers the speed BMW writes onto the map. In Sport and Track
  it takes the right part of the blue field, the gear and the speed go to the left of it. It is not on the centre screen's tile. *Theme > Details > BMW map*
  says what the car shows there; *All settings* can turn it off.
- While the cluster shows another page than Map, the centre screen's map moves about once a second.
- The speed limit sign shows what BMW's own display is told to show, or else BMW's map data. If the car sends neither, or it
  is not clear, there is no sign. *Theme > Details > Speed limit* shows what the car sends. The road's own signs always count.

## The head-up display

- BMW's own speed and speed limit stay at the bottom left; an app cannot move them. The theme draws around them. Set BMW's
  HUD to its plainest view, so that BMW's own M rev band is not under this one.
- **Theme > HUD boost**: a bar with a mark at the target, or numbers. It shows on the Power and Boost pages, and always in Track. The Media page has the song's cover.
- **HUD rev gauge**: the L, the straight one, or by mode (Auto).
- In Road the gear stands on a line right above BMW's own speed.
- The BC button (end of the turn signal stalk) turns the page on the cluster and the HUD together. A turn under half a mile
  away covers the HUD's page; pressing BC shows the page for 8 seconds, then the turn comes back.
- *All settings* has its position (left / right, up / down) and the theme's own speed (off, as BMW shows it).
- The next turn comes from Apple Maps or BMW's route. For a BMW route it cannot read, the theme's HUD steps aside for BMW's card.
- Only one app can have the HUD. If another one (Redline, Cluster functions) shows there, this one stays off it.

## The steering wheel menu

- The list button opens it, the roller changes the page, a press on the roller goes from the cluster to the HUD and back.
  While it is closed, the roller opens BMW's own list (songs, stations): the theme steps aside and comes back when the
  list goes. *All settings* can turn that off, then the roller does nothing by itself.
- It needs **Controller gate 1.3.0** or newer; without it the BC button does the pages and the wheel stays BMW's.
- While the theme shows, that button and the roller do not open BMW's own list. *All settings* can turn the menu off.

- SHIFT comes at 6,800 rpm, in red. On *Revs only* Sport and Track have the gear with the rev gauge; on the Simplified page there is the rev gauge alone, right
  above BMW's own speed.

## The centre screen

- The top bar and BMW's bar on the left are hidden. Tap that edge of the screen and it comes for 5 seconds. *Settings > Hide the
  top and left bars* turns that off.
- After a pull the best torque, power and boost stay for 5 seconds, in amber, here. The cluster shows live numbers.
- It is an app: BMW's own home screen and menus stay as they are.
- Home is a row of up to thirteen widgets: pull it sideways, tap one to open it. **Add widget** at its end (or Theme >
  Widgets) adds, moves and removes them. The red arrow and the house in the header lead back.
- It cannot start CarPlay, play or skip: no way to order that is known.
- **Temperatures** has coolant, oil and intake air, and the last ten minutes of them.
- **Engine** opens the Sport gauges, **Power** the five slanted gauges.
- **Setup** shows what is on now, M1 and M2. **Gear Shift Assistant**: if the car does not name it, tap ON or OFF for the everyday setup,
  M1 and M2. That only changes what is shown; the car's own menu is where it is switched.
- The car is shown in 36 views of the same 3D model as on the cluster (credit: NOTICE).

## The roll timer

- 60 to 130 and 100 to 150 mph (tap the title to change), from the car's own speed signal. It starts by itself. The last
  40 runs are kept, each with its graph, splits, shifts, distance and the air it was run in.
- Altitude and density altitude come from the engine unit's air pressure, the outside sensor and, while it is fresh, the forecast's
  humidity: good for comparing runs, not surveyed. A run that went downhill by more than 2 % is kept but is no best time.
- Use it on a closed course.

## The weather

- The car's own position, rounded to about a kilometre, goes to open-meteo.com (forecast) and nominatim.openstreetmap.org
  (the town's name), every 20 minutes. Nothing else leaves the car. *Theme > Weather* turns it off.
- It needs internet for the head unit: **MGU Store > Settings > Wi-Fi**, for example the phone's hotspot. Without it the
  last forecast stays with its age, and the temperature is the car's own.

## Lyrics

- On the Media tile and page, with a page of their own. **LYRICS ON / OFF**, **FULL LYRICS**, three layouts, the timing and **PASSENGER MODE** are behind the small
  button at the top right of the Media page. They show while parked; passenger mode keeps them on
  while driving, on this screen only. It is for the passenger: the driver must not read them.
- The song's title and artist go to lrclib.net, a free database, when a new song plays and the words are on screen. Many songs have
  timed words, some have none. They are kept in memory only.

## What it does not do

- It never writes to the car. Boost and IAT are read requests to the engine unit, only while a page shows them
  (*Read boost and IAT from the engine* turns them off).
- HP and TQ are the engine unit's own calculated crank figures, not a dyno's. With a tune that does not rescale the
  torque model they can read wrong. The white marks are the peaks of this drive.
- Setup: the engine comes from the car. Chassis, steering and brakes come from it too if it names them; if not, the page
  shows the M1 / M2 setup saved under **All settings** and says "saved setup". Change it there when you change M1 or M2 in
  the car. With no M button on it shows `--`.
- The gear is the one the car's own cluster shows. If the car does not send it, it is worked out from revs and speed; rolling
  out of gear shows N.
- The revs and speed are for the driver's comfort, not a certified speedometer.

## When BMW's cluster comes back by itself

Driving off with a door open, a new warning message (15 s), 37 degF and falling (15 s), no fresh speed or revs, an error, or BMW wanting the panel.
If the app hangs, the theme fades out within about 2 s.

Credits: `apps/shounki_cluster/NOTICE`, `LICENSES/`.

## Amber Lights (an app of its own)

The front amber LEDs held on while the car is **parked**, for photos and shows. On a G82 with laser lights only the outer
hook has amber LEDs; the inner one stays white. **White off while amber is on** tries to switch that white off (not yet tried on a car).

- They are the turn signals, so this is not for the road. It lets go when the car moves, the parking brake is released, or a signal or
  the hazards are used; after three minutes at most; and it rests as long as it was on. It is always off when the app starts.
- **Find the amber LEDs** once: ignition on, exterior lights off, parking brake on, hazards off. Switch it on, and press the hazard
  button when the status line says so. It only reads the headlights then.
- If the headlights are of a kind it does not know, it asks the body controller for both signals instead, rear ones too.
- Close any light show in other apps first.
