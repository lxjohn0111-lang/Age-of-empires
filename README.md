# Banners of the Realm

A medieval real-time strategy game for the browser, built for CrazyGames with the CrazyGames SDK v3.
Gather resources, raise a town through four ages, field armies with counters and siege, and win by
conquest, by holding every Sacred Shrine, or by finishing a Wonder.

All names, factions, art, models, textures, icons, music and sound effects are original and generated
in code (three.js geometry, canvas textures, Web Audio synthesis). There are no external assets.

## Build and run

```bash
npm install
npm run build     # bundles to dist/ and creates banners-of-the-realm.zip
npm run serve     # serves dist/ at http://localhost:8080
```

To publish, upload `banners-of-the-realm.zip` (or the contents of `dist/`) to the CrazyGames developer portal.

## Game flow

- The game opens straight into play. The first launch is a guided tutorial match; every later launch
  starts a quick battle with the last used setup. Menus appear only after a match ends or the player
  opens the pause menu.
- Main menu: Quick Battle (faction, map, difficulty, 1 to 3 enemies), Campaign (10 regions, 3 stars each),
  Factions, Achievements, Settings, How to Play.
- Four ages: Age of Hearth, Age of Banners, Age of Keeps, Age of Crowns. Each age-up offers a choice of
  two Royal Decrees (permanent boons).
- Four factions with their own bonuses and unique units: Crown of Aldmoor, Sun Dominion, Iron March and
  Jade Steppe Horde.
- Five maps: Heartlands, Mirror Lake, Twin Fords, Blackwood, Golden Highlands.

## Progression

- XP and levels with ranks. Factions, maps and higher difficulties unlock as you level up.
- 15 achievements, a daily login reward with a 7-day streak, and 3 daily battle quests.
- After each match, a battle report shows stats, a timeline and an XP breakdown.

## Controls

| Input | Action |
|---|---|
| Left click / drag | Select / box select (Shift adds, double-click or Ctrl selects the same type) |
| Right click | Move, gather, build, attack, garrison; sets a rally point for buildings |
| Q W E R T / A S D F G / Z X C V B | Command grid hotkeys (Shift+train queues 5) |
| Ctrl+1..9, then 1..9 | Control groups (double-tap to center) |
| H, `.`, Space | Town Center, idle villager, jump to last alert |
| Arrows, screen edge, middle drag, wheel | Camera |
| Esc / F10 | Cancel, or open the pause menu |

On touch devices:

| Gesture | Action |
|---|---|
| Tap | Select, or command the current selection (move, gather, attack, build) |
| Double-tap a unit | Select every unit of that type on screen |
| Long-press, then drag | Box-select a group (a long-press without dragging selects or clears) |
| One-finger drag / pinch | Pan / zoom the camera |
| Long-press a command button | Show its cost and details |
| ✕ on the selection panel, ✕ Cancel on the hint bar | Clear the selection, cancel placement |

## Screen layouts

`Game.layout()` in `src/main.js` picks one of three in-match layouts and exposes the view rectangle as CSS
variables (`--top-h`, `--view-w`, `--view-r`, `--view-b`), so every floating panel stays inside the playfield:

- Desktop and landscape tablets: top bar, bottom HUD with minimap, selection panel and command grid.
- Portrait (phones and tablets): the bottom HUD stacks the selection strip, then the minimap beside the command
  grid, then the banner. Phones narrower than 600 px get a two-row top bar.
- Landscape phones (height under 540 px): slim top bar, command panel on the right and a banner strip under the view.

Objectives fold to the current goal on phones, alerts sit between the objectives and the victory timers (or below
them), and the hint bar, Royal Decree and XP toasts stack up from the bottom of the view.

## CrazyGames integration (`src/sdk.js`)

- `SDK.init()`, `loadingStart/Stop`, `gameplayStart/Stop` (paused during menus, pause and ads),
  `happytime()` on victory, and the mute setting.
- Midgame ads play between matches (at least 180 s apart, never before the first match).
- Rewarded ads: the War Chest (+250 of every resource, in-match, with a cooldown) and Double XP on the
  battle report.
- Progress is saved with `SDK.data` (falls back to `localStorage` outside CrazyGames).
- A banner sits in its own slot inside the bottom HUD bar (on landscape phones, in a strip under the view), so it
  never covers the playfield. On phones the in-match banner is left out when it would leave too little playfield. It refreshes
  at most every 75 s and is hidden while an ad plays. Banner sizes are 728x90, 468x60 or 320x50 depending on
  screen width.

Settings at the top of `src/sdk.js`:

```js
export const SDK_CONFIG = {
  SHOW_BANNER_DURING_GAMEPLAY: true, // set to false to show the banner only in menus
  BANNER_REFRESH_SECONDS: 75,
  MIDGAME_MIN_INTERVAL: 180,
  SHOW_DEV_PLACEHOLDER: true,        // grey placeholder in the banner slot when not on CrazyGames
};
```

Check the current CrazyGames ad guidelines before release. If banners during gameplay are not allowed for
your game, set `SHOW_BANNER_DURING_GAMEPLAY` to `false` and the banner will only show in menus.

## Project layout

```
src/main.js          game loop, match setup, layout, banner placement
src/sdk.js           CrazyGames SDK wrapper
src/progression.js   XP, unlocks, campaign, achievements, daily rewards and quests
src/audio.js         procedural sound effects and music
src/input.js         mouse, keyboard and touch controls
src/game/            simulation: world, entities, players, AI, fog of war, definitions
src/world/           map generation and pathfinding grid
src/render/          three.js renderer, procedural models, terrain, textures, particles
src/ui/              HUD, minimap, menus, icons, theme
public/              index.html and style.css
```
