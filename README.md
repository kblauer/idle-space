# Idle Space

A multiplayer idle space game for desktop and mobile browsers.

## Develop

Needs Node 24+ and pnpm. Docker is only needed for persistence and the smoke test.

```sh
pnpm install
pnpm dev        # client on http://localhost:5173, game server on :2567
```

Accounts and pilots are kept in memory unless `DATABASE_URL` is set. To test on a phone, open the "Network" address
that Vite prints. "Continue as test pilot" signs in without Google. Each browser profile has its own session, so use a
private window for a second pilot. Settings are read from `.env`, see `.env.example`.

| Command | Purpose |
|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | Static checks and unit tests |
| `pnpm stack:up` / `pnpm stack:down` | Run the production image with PostgreSQL on http://localhost:8080 |
| `pnpm e2e` | Browser smoke test against the running stack, or against `BASE_URL` |
| `pnpm db:generate` | Create a migration after editing `packages/server/src/db/schema.ts` |

PostgreSQL store tests are skipped unless `TEST_DATABASE_URL` points to a migrated database.

## Layout

- `packages/shared`: game rules used by both sides, such as flights, the universe and message names
- `packages/server`: Colyseus rooms, accounts ([Better Auth](https://better-auth.com)) and PostgreSQL persistence
- `packages/client`: React Three Fiber scene and HTML interface

## Design rules

- **The server decides.** Clients send intentions ("set course to Cinder"), never results.
- **Progress is a function of time.** A flight is stored once as a list of legs with departure and arrival. Any
  position is calculated from it, so trips continue while a pilot is offline and need no server ticks. Manual
  flying works the same way: each helm order starts a new leg. Mining is stored as a rock with a start and an end.
  A factory is a network of steady rates, which only change when the storage runs out of something. Auto-miners add
  steady rates to the storage of their station. A battle is stored as the enemies, the ship and the pilot's commands,
  and both sides work out the same fight from those.
- **Real scale.** Positions and sizes are in metres, and a system has its star at the origin. Ships are 34 to
  160 m long, stations 2 to 9 km across, and planets thousands of kilometres.
- **Generated worlds are seeded.** Systems, stations, asteroid belts and their rocks are random, but come out the same on
  the server and on every client. Changing how they are generated moves the places that pilots are at, and the rocks that
  they are mining. New systems go to the end of the list in `galaxy.ts`.
- **There is always a free berth.** Ships get one that nobody else has. When a station is full they share, and pilots see
  their own ship there instead of the other.
- **One server process.** Live rooms are held in memory. More than one replica needs shared Colyseus presence first.
- **Migrations must suit the previous version too.** The new server applies them on startup, while the old one may
  still be serving players.

## Travel

| Method | Used for | Behaviour |
|---|---|---|
| Normal engines | Up to 50 km | Steered by hand or by the autopilot, up to 240 to 400 m/s without modules |
| FTL drive | Anywhere else in the system | Spools for 5 s, then flies straight there. Cannot be stopped |
| Warp drive | Other systems | Spools for 12 s, then arrives at the star. Cannot be stopped |

The galaxy has 64 systems: four that were made by hand, and those that `packages/shared/src/galaxy.ts` generates around
them. On the map, drag to move the galaxy, and scroll or pinch to zoom.

Drag to look around, and scroll or pinch to zoom. Click anything in view, or open the map (`M`), to choose a target.
In a fight, `1` to `3` use the abilities and `F` picks the next enemy. At the helm, `W`/`S` set the throttle, `A`/`D` and the arrow keys steer, and `X` cuts the throttle. Keys can be
changed under **Settings** and are saved in the browser.

## Stations

| Size | Pads | Variants |
|---|---|---|
| Small | 3 to 6 small and medium ones, on platforms outside | Terrace, pier, mast |
| Medium | 10 to 14 of all sizes, in a hall | Ring, spire, cluster |
| Large | 30 to 50 of all sizes on several levels, in a hall about 2 km long | Citadel, disc, dockyard |

Pads are small (80 m across), medium (140 m) or large (240 m). Ships use the smallest free one that they fit on, and
cannot dock at stations where all pads are too small.

The id of a station decides its variant and everything random about it. `packages/shared/src/stationLayout.ts` has what
flights need to know, which are the berths and the free space around them. `packages/client/src/scene/stationModel.ts` builds
the rest from blocks, and its test checks that nothing is in the way of ships. Each block has one of the materials in
`surfaces.ts`, which are painted in the browser.

## Sound

Music and effects are synthesized in the browser by `packages/client/src/audio`, so there are no audio files. The music
is composed while it plays: each system has its own key, and stations, factories and drives change the mood. Volumes are
under **Settings**. Browsers allow sound only after the first click or key, and it pauses while the tab is hidden.

## Windows

Everything in the menu opens in a window of its own. Several can be open at once: drag them by their title, and resize them
at the lower right corner. `Esc` closes the one in front. Flying by keyboard keeps working meanwhile. Which windows are
open, where and how large is saved in the browser. **Settings** has a button to reset it.

The parts of the interface are in `packages/client/src/ui/kit`, with their colours and fonts in `kit.css`. All corners are
square.

## Debugging

The **Debug** window shows the ship's exact position and flight, gives and takes credits, cargo and ship modules, and teleports
the ship to any place, target or point in space. Only the Google accounts listed in `DEBUG_EMAILS` on the server, separated
by commas, get to see it, and the server ignores such orders from anyone else. Where test pilots can sign in, which is never
the case on the live site, everyone may debug unless `DEBUG_EMAILS` is set.

## Mining and trade

Every system has one to four asteroid belts. Point at an asteroid to see its mineral, click it, and choose **Mine**. The
autopilot flies there first if it is more than 1 km away. Each cycle of 6 s adds one unit to the hold, which has room
for 100 in the smallest ship. Mining goes on while the pilot is offline, until the hold is full or the ship is ordered elsewhere. Every station
buys everything under **Sell**. Minerals have fixed prices, and each production step adds 20% to the value of what goes in.

## Contracts

While docked, **Contracts** lists what the station offers. Every station has its own list, which changes every 20 minutes.
A pilot can have 5 contracts at a time, and can abandon them for free.

| Kind | Task | Reward depends on |
|---|---|---|
| Extermination | Destroy 2 to 6 waves of enemies at a site in the same system, then report back to the station | The threat, from 1 to 8 |
| Hauling | Bring freight to another station, usually in another system | Units and distance |

Freight takes up space in the hold and cannot be sold. Every list has an extermination contract that the smallest ship can
win without modules, and a hauling contract of at most 10 units to a station where all ships can dock. The rules are in
`packages/shared/src/contracts.ts`.

## Combat

**Set waypoint** shows the site, and **Attack** sends the ship there. It fights by itself, also while the pilot is offline,
but a pilot who helps can win against stronger enemies:

- **Focus**: click an enemy to make all weapons fire at it. Otherwise they spread their fire.
- **Overcharge**: weapons deal double damage for 5 s.
- **Brace**: the ship takes 80% less damage for 3 s. Best against heavy shots, which large enemies charge for 3 s.
- **Ion pulse**: stuns all enemies for 3 s and interrupts heavy shots. Enemies that charge take more damage meanwhile.

All ships have a hull and guns of their own. Shields, weapons and engine modules add to that, because faster ships are harder
to hit. A ship that loses or retreats keeps its contract and only needs a minute for repairs. The list of contracts shows how
a fight would go for the current ship.

The rules are in `packages/shared/src/battle.ts` and the enemies in `enemies.ts`. Tests there play the fights with typical
ships, so run them after changing a number. Where enemies fly is only decoration, which clients work out themselves in
`packages/client/src/scene/battle`.

## Auto-miners

An auto-miner stays at an asteroid and sends what it mines to the storage of a station in the same system. Load it into
the hold, choose it under **Cargo**, then **Fire at an asteroid**, and pick a station and one of the asteroids, which are
listed by distance. The autopilot flies there first if it is out of range, and the miner is fired on arrival, even if the
pilot is offline. Giving up the trip keeps the miner in the hold.

| Miner | Efficiency | Units per minute | Made of |
|---|---|---|---|
| Mk I | 20% | 2 | 8 silicon, in an assembler |
| Mk II | 50% | 5 | A Mk I, servo motors and frames, in a shipyard |
| Mk III | 100% | 10 | A Mk II, beam emitters and processors, in a shipyard |

They work until they are recalled under **Station**, which puts them back into the storage there. Each pilot can have 10 at
work. The tiers are in `packages/shared/src/autoMiners.ts`, and `launch.ts` has the rules for firing.

## Factories

While docked, open **Station** to move cargo into the station's storage and to buy factories. The storage has no limit, and
each pilot has a separate one at every station. Small stations have room for 2 factories per pilot, medium ones for 3 and
large ones for 5. Each can be switched off in the list, which keeps its machines. What is left of a unit that no factory
makes or uses any more, and no auto-miner sends, is dropped from the storage.

**Design** opens the factory floor. Import ports put an item from the storage onto a belt, machines turn items into others,
and export ports put what arrives back into the storage. Changes are a draft, with a preview of its rates, until they are
built. Machines cost credits, which are paid back when they are removed.

| Machine | Squares | Makes |
|---|---|---|
| Smelter | 2 × 2 | Metals and silicon from minerals |
| Press | 2 × 2 | Rods, wafers, coils and filaments |
| Assembler | 3 × 3 | Frames, motors and circuits, and drive cores, processors and reactor cores from those. Mk I auto-miners |
| Shipyard | 4 × 4 | Ship modules and better auto-miners |

Machines take items along their whole back and put their product out along their whole front, one belt per square. When
a belt brings a machine something new, the machine chooses a recipe that uses it, unless its own already uses as much of
what arrives.

Drag a part to move it; with a finger, tap it first. Clicking a part while another one is about to be placed selects it,
but ports, splitters and crossings replace a belt. To select several parts, drag from a free square or use **Select
area**. They can be moved, turned, copied and removed together, and `Shift` adds to the selection. Copies can be pasted
into other factories. **Blueprints** saves a selection or a whole factory to the pilot's account, up to 50.

On a keyboard, the buttons show their keys. All but `Esc` can be changed under **Settings**:

| Key | Does |
|---|---|
| `1`–`9` | Belt, splitter, crossing, import port, export port, smelter, press, assembler, shipyard |
| `V`, `S`, `X` | Select, select area, erase |
| `R`, `Shift`+`R` | Rotate the selected, dragged or next parts |
| `Q` | Continue with a part like the one under the mouse |
| `Ctrl`+`C`, `Ctrl`+`V` | Copy the selection and place it, place it again |
| `Ctrl`+`Z`, `Ctrl`+`Y` | Undo, redo |
| `Delete` | Remove the selected parts |
| Right click | Remove the part under the mouse, or all that it is dragged over. With a part about to be placed, go back to selecting |
| `B`, `P`, `C` | Build, open the blueprints, open the recipes |
| `Esc` | Cancel, clear the selection, then close the factory |

**Recipes** on the factory screen lists everything that machines can make. Choosing one shows a flowchart of all its steps
from the minerals on, with the number of machines that keep each other busy, and what it is used to make. Following those
buttons or the steps of the chart shows the path so far, which leads back. **Pin** keeps a recipe in a window over the
factory floor, which **Pinned recipe** shows and hides. It is saved in the browser.

Recipes are in `packages/shared/src/items.ts` and `modules.ts`, and `flow.ts` works out the rates. Belts carry 60 units per
minute. Items on the same belt do not block each other: one that is not needed waits, and the others move on. Belts fill at
once, so a new factory has its full speed from the start. They are drawn as fast as what they carry, and ports show their
rates.

## Ships

| Ship | Price | Pad | Top speed | Hold | Hull | Guns | Shield | Squares for modules |
|---|---|---|---|---|---|---|---|---|
| Wayfarer | Every pilot begins with one | Small | 400 m/s | 100 | 250 | 14 | None | 98 |
| Halberd | 50,000 cr | Medium | 320 m/s | 400 | 700 | 40 | 200 | 195 |
| Colossus | 400,000 cr | Large | 240 m/s | 1,500 | 2,000 | 110 | 1,000 | 387 |

While docked, **Ship** has a list of the others. A pilot has one ship at a time: buying another one costs the difference,
and going back to a cheaper one pays it back. The modules stay in the station's storage. Heavier ships get less out of each
engine module, but have more bays.

Ship types are in `packages/shared/src/ships.ts`, and their models in `packages/client/src/scene/ships`. A test checks that
each model fits on its pad and carries its weapons where its grid has hardpoints.

## Ship modules

**Ship** shows the ship from above with its grid. Modules come from the storage of the station where the ship is docked.
Engines only fit the engine bays, weapons and mining lasers must cover a hardpoint, and all others go into the hull. What
is on the hardpoints can be seen on the ship, by everyone.

## Deploy to Railway

`railway.json` configures the build, health check and shutdown. One-time setup:

1. Push this repository to GitHub.
2. In Railway, create a project, add **PostgreSQL**, then add a service from the GitHub repository.
3. On that service, set the variable `DATABASE_URL` to `${{Postgres.DATABASE_URL}}`.
4. In its settings, select the `main` branch, turn on **Wait for CI**, and generate a public domain.
5. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), create an OAuth client of the type
   "Web application" with the redirect URI `https://<public domain>/api/auth/callback/google`. Publish the app under
   **Audience**, or only listed test users can sign in.
6. On the service, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from there, and `AUTH_SECRET` to a random text, such
   as the output of `openssl rand -base64 32`. With a custom domain, also set `BASE_URL` to `https://<custom domain>`.
7. To use the debug window on the live site, set `DEBUG_EMAILS` to the address of your Google account.

The server refuses to start without settings 3 and 6, and Railway then keeps the previous version running.

Each push to `main` is then deployed once the CI workflow passes.
