# Noxara Client

The part of Noxara that runs inside Minecraft. It is one Fabric mod and needs no other mod.

Works on Minecraft 26.3 with Fabric 0.19.0 or newer.

## How it starts

The launcher copies `assets/client/noxara-26.3.jar` to its own `client` folder and tells Fabric to load it. Nothing is added to the mods folder of the player.

| On the Home page | What the game gets |
| --- | --- |
| Standard | Only the menus, and a Vanilla instance starts with Fabric to show them. They can be turned off in Settings, then Minecraft starts exactly as it is |
| Noxara Client | Menus, mods, HUD, zoom, cloaks and the speed mods |

## Speed

`client/speed` has Noxara's own optimizers: Smart HUD (the finished HUD is drawn again instead of built again) and Behind walls (hidden mobs, items and chests are not drawn). In the game: Mods, Performance. The speed test there compares them in your own world.

The launcher also gives Java the options that Mojang has in the version file, see `src/main/services/java-options.ts`.

## Discord

The mod writes `@noxara at menu`, `world` or `server`. The launcher shows that on Discord, see `src/main/services/presence.ts`. The pictures are in the website under `public/discord`, so they show once the website is online with them.

## Speed mods

Noxara Client also loads Sodium, Lithium, FerriteCore, ImmediatelyFast and BadOptimizations. They are made by others and are not in this project. The launcher gets the newest finished version from Modrinth, checks its hash and keeps it in its own folder. Look at `src/main/services/speed-mods.ts`.

A speed mod stays out when the player already has it, or has a mod that does not work with it. If the game closes before the menu shows, the next start is without them.

## Other players

The launcher writes the worn cloak into `cloaks/worn.txt` (the name of the picture and if it glows). The game looks at that file once a second, so a change in the wardrobe shows up without a restart.

When the player said yes, the game asks the Noxara website once a minute who on the server uses Noxara. They get the icon, and with an account also their cloaks. The game never gets the account token, only a pass that works for this and nothing else, for one day. The rules are in the website's `docs/launcher-api.md`.

## Keys

- Right Shift: mods
- V: Freelook, B: Snaplook, N: save a waypoint, K: stopwatch
- C: zoom, scroll to change how far
- Both can be changed in Minecraft's Controls

## Build it again

1. Install JDK 25 and set `JAVA_HOME` to its folder.
2. Start a Fabric 26.3 instance once, so its files are on the PC.
3. Run `npm run build:client`.

This writes the jar and its hash in `src/shared/constants/client-build.json`. The launcher refuses a jar with another hash.

## Where things are

Everything is in `src/main/java/dev/noxara`.

| Folder | What is inside |
| --- | --- |
| `core` | Settings, counters and the calls to the website. No Minecraft code, so other versions can use it too |
| `client/mods` | The mods. A new one goes in the list in `Mods.java` |
| `client/screen` | Main menu, ESC screen, mod menu, HUD editor |
| `client/gfx` | Drawing: panels, icons, the island, the cloak |
| `client/mixin` | The places where Noxara hooks into Minecraft |

Minecraft's own files are never part of this project or the jar.

Font: Inter (SIL OFL). Icons: Lucide (ISC). Both licenses are in the jar.
