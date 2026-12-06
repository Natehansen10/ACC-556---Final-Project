---
name: Family Health Tracker
description: One family's daily health habits on one board.
colors:
  ink: "#1c1b1a"
  muted-ink: "#5e5a54"
  page: "#f7f1e8"
  surface: "#fffdf8"
  divider: "#e1dcd3"
  track: "#ece4d6"
  upcoming: "#cfc9bf"
  faint: "#878279"
  focus: "#4a4741"
  charcoal-900: "#19191c"
  charcoal-800: "#222428"
  stone-700: "#4a4741"
  stone-600: "#6b665e"
  stone-500: "#a8a5a0"
  stone-200: "#e6dfd3"
  stone-100: "#efe9de"
  olive-100: "#eef0e4"
  olive-500: "#5c6f5d"
  olive-600: "#4f6150"
  olive-700: "#34432f"
  error-800: "#991b1b"
  error-50: "#fef2f2"
  heart: "#b05a48"
  heart-ink: "#8a3f30"
  heart-100: "#f6e8e2"
  gold: "#b8860b"
  medal-gold: "#d9b23c"
  medal-silver: "#a9adb4"
  medal-bronze: "#c0814a"
  strava: "#c93b00"
  strava-ink: "#b33400"
  viz-series: "#9a6417"
  viz-track: "#efe0c2"
  viz-track-edge: "#9a6417"
  viz-month-1: "#b8893f"
  viz-month-2: "#9a6417"
  viz-month-3: "#6b4510"
  viz-grid: "#e1dcd3"
  viz-ink: "#1c1b1a"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    lineHeight: 1.625
rounded:
  sm: "2px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  card: "28px"
  card-lg: "32px"
  card-row: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.charcoal-800}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
    padding: "0 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.charcoal-900}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    borderColor: "{colors.stone-700}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "44px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.stone-700}"
    rounded: "{rounded.full}"
    height: "44px"
  button-quiet-hover:
    backgroundColor: "{colors.stone-100}"
  card:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.divider}"
    rounded: "{rounded.card}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.stone-700}"
    rounded: "{rounded.xl}"
    height: "44px"
  segment-track:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.full}"
  segment-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.divider}"
    rounded: "{rounded.full}"
    height: "44px"
  check-row:
    backgroundColor: "{colors.page}"
    borderColor: "{colors.divider}"
    rounded: "{rounded.xl}"
    height: "64px"
  check-row-done:
    backgroundColor: "{colors.olive-100}"
    textColor: "{colors.olive-700}"
  day-dot-done:
    backgroundColor: "{colors.olive-600}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
    size: "24px"
  header:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    borderColor: "{colors.divider}"
  tab-active:
    backgroundColor: "{colors.charcoal-800}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
---

# Design System: Family Health Tracker

This file records the visual system after the Nov 2026 "Oatmeal" redesign (branch `feat/oatmeal-redesign`). Change it together with `app/globals.css` and `components/ui.tsx`. Last checked against the app on Dec 3, 2026, through PR 62 (medallions, celebrations, countdowns, the prize card, count goals, workout plans, the face grid).

This is the app recipe that `CLAUDE.md` and the nate-taste skill point to. Who wins when sources disagree: Nate's words now, then this file, then nate-taste's core rules. Where this file is silent, ask or offer options; don't fill the gap with a default.

The system was adapted from `design/DESIGN.reference.md`, an analysis of Oura's design language (OpenDesignMD, MIT). That file is a reference for feel only. The tokens in this file win wherever the two differ. We do not use Oura's logo, photos, product names, or its blue call-to-action color.

## Recipe at a glance

How this app sits on the nate-taste options menu. Numbers are field guide effects (`.design-guide/catalog/index.md`).

| Dimension | This app |
| --- | --- |
| Palette | Own palette, "Oatmeal Journal": oatmeal page, cream cards, charcoal actions, olive for done, heart red for the pulse, ochre for charts. Muted throughout. |
| Type | Bold sans: Inter only, 600 with tight tracking for titles (11). |
| Depth in light mode | Hairline flat. Surface steps, no card shadows. Shadows only on tooltips and the celebration (see Elevation). |
| Corners | Round: 28 to 32px cards, 24px row cards, 12px inside cards, pills everywhere else. Concentric (18). |
| Character | None as a ground. The character lives in the drawings instead: the pulse line, Journey pictures, medallions, the podium. |
| Motion personality | Calm ease-out (`--ease-out-expo`) with springy pills (`--ease-spring`). Rich and intentional: a launch moment, entrances, earned celebrations, small loops that mean something. |
| Layout | Stacked cards on phones; goals left, family right on laptops. Large families switch to a face grid. |
| Dark mode | None. Light only. |

Effects in use: 01 easing and spring, 02 entrances (Rise), 05 microinteractions (press, pops, bursts), 07 text reveals (login, launch), 18 concentric corners, 21 optimistic check-ins, 23 reduced motion, 25 haptics (Android), 27 interruptible sliding pills, 33 earned celebrations, 39 sheets that ease in and out, 17 bento (the store's This week), 29 tilt and glare (rare store items), 40 undo instead of confirm (purchases). Grounds appear only as banner art (contours, shippo, dunes, sunburst). Not in use: 14 layered shadows, 15 texture, 31 rolling digits (counts animate by counting up, not by rolling).

## Overview

**Creative North Star: "The Oatmeal Journal".** A paper journal the family keeps together: warm oatmeal page, cream cards, clean sans titles, one mark per day. Calm, warm, premium. A considered object, not a fitness app.

A warm oatmeal page with cream cards, a header the same color as the page, one charcoal color for actions, and olive only for "done" and "won". Checking in is the main event: each of your goals is one large button. Everything else is quieter. Mobile first, with a tab bar at the bottom on phones.

**Key Characteristics:**
- Every control is at least 44px tall; the check-in button is 64px.
- Charcoal for actions and selection; olive only for completion, met targets, positive change, and prizes.
- Done = olive circle with a check, missed = faint dot, today not yet = open ring. Never color alone.
- One font, Inter: semibold with tight tracking for titles, regular for everything else.
- Depth comes from surface steps (page, then card, then tint) and hairlines. No shadows on cards.
- Plain HTML/CSS charts in a warm ochre ramp, separate from the olive "done" color.
- Light mode only.

## Colors

Warm neutrals, one charcoal action ramp, and one olive for success. Token names in `app/globals.css` keep their old names (`accent-*`, `success-*`, `--viz-*`) so classes did not change. Every text pair passes WCAG AA; the ratios below are computed, not estimated.

### Primary
- **Charcoal and Stone** (the `accent-*` ramp): `accent-900` #19191c (primary hover, tooltips), `accent-800` #222428 (primary buttons, active tab pill; white text 15.5:1), `accent-700` #4a4741 (quiet buttons, links, input borders, today ring, progress fill; 9.1:1 on surface), `accent-600` #6b665e, `accent-500` #a8a5a0, `accent-200` #e6dfd3 (progress track, neutral chips, selection), `accent-100` #efe9de (quiet-button hover).
- **Focus** (#4a4741): the 2px focus outline on every control (8.2:1 on the page, 9.1:1 on surface).

### Secondary
- **Olive** (the `success-*` ramp): `success-100` #eef0e4 (done row tint, "All done today" chip), `success-500` #5c6f5d (hover tints), `success-600` #4f6150 (brand mark, fills behind white checks, 6.65:1), `success-700` #34432f (text on the tint, 9.2:1).

### Tertiary
- **Strava Orange** (#c93b00, text #b33400): darkened from the brand orange so white text passes AA (5.1:1). Only on Strava's own controls. Unchanged.
- **Error** (red-800 #991b1b on red-50 #fef2f2, 7.6:1): failed actions only. Unchanged.

### Heart
- **Heart** `--heart` #b05a48, text `--heart-ink` #8a3f30, tint `--heart-100` #f6e8e2. Only for the family pulse line, the heartbeat line on the launch screen and the login page, the heartbeat line and the route on "Today's workout", cheers, and the family journey trail. Never for errors or missed days. A day with no workout is drawn in stone (`accent-500`), not in heart: resting, not an alarm.

### Gold
- **Gold** `--gold` #b8860b: a whole-family day on the monthly page's "Everyone's month" grid (a non-text mark, 3.2:1 on surface). Never text.
- **Medal metals** (Leaderboard podium only): gold #d9b23c, silver #a9adb4, bronze #c0814a ring the top three.
- **Prize and countdown "gold"** reuse the chart ochre: the prize bar past the 90% line is `--viz-1` with a shine; a countdown inside 7 days turns its card `--viz-track` and its ring `--viz-1`.

### Medallions (illustration only)
Medallions are original SVG artwork (`lib/medallion-face.ts`), so they get their own colors. Nothing else in the UI may borrow them.
- **Sport colors** [face, edge]: run #c0614d/#8a3f30, walk #6f8a70/#435544, hike #8a6a3c/#553f1e, ride #4f7593/#2d4a62, swim #3a8f92/#1f5e61, strength #7a5a8c/#4c3560, streak #d08a2c/#94580f, pace #b8502f/#7c2f17, lifetime total #5a5650/#2e2c29, race #3f4a6b/#232a40, old goal #9a6417/#6b4510.
- **Metal rims** for ladders (lifetime totals, streaks, pace) [edge, highlight, middle]: bronze #7a4a24/#d79a64/#a2683b, silver #7d8792/#eef1f4/#a9b2bc, gold #8f6408/#f6d77d/#c4952a.
- **Locked**: grey and dashed, no shine.
- **Celebration confetti** mixes ochre, heart, olive #5c6f5d, #b8893f, stone #4a4741 and a warm yellow #e3b04b. Confetti only, never UI.

### Game (Play, the coin count)
The game layer (sql/26) reuses the chart ochre, with its own token names so a search finds every game number.
- **Game Ochre** `--color-game` (= `--viz-1` #9a6417, 4.9:1 on surface): token counts, prices, game laps, "+15" rows. Text, by exception (see The Two Ledgers Rule).
- **Game Tint** `--color-game-100` (= `--viz-track` #efe0c2): affordable upgrade pills, found Secrets.
- **Coin** `--color-coin` (= `--viz-month-1` #b8893f): the coin drawing and the undo toast's timer line. Never text.

### Game art (illustration only)
The character, gear, frames, banners and track scenes are original SVG (`components/game/art.tsx`). Like medallions, these colors are for the drawings only and nothing else in the UI may borrow them.
- **Character**: a bone rig, side-on, facing right (viewBox -4 -10 68 110). Head center (31, 17), radius 15.5, about a third of the height so faces read at 36px. Shoulder (30.5, 39), hip (30, 60), knee (30, 78), feet at y 96. Two eyes in 3/4 view with a white highlight, brows in the hair color, a blush at 22% heart. Hair has a back and a front layer; hats and glasses sit in head space. Far limbs, far sleeve and far shoe are 18% darker. Proportions follow Kenney's Toon Characters (CC0); the stride is adapted from "Free Animated running character" (CC BY 4.0), credited on Play, Me.
- **Front view** (Dec 6, Nate: "when we are editing the character it should be a front profile, not from the side"): the Me preview, round portraits and face swatches show the character facing you; the track and family track stay side-on because they run. Same canvas, head, neck, torso, hips and feet as the side rig. Eyes at x 25.4 and 36.6 (same size; Wink closes the right one), a brow over each, a blush on each cheek, an ear each side in the darker skin, the mouth centered. Shoulders at x 23.5 and 38.5, legs at x 27 and 35, shoes pointing slightly out, both sides the same shade. Front hair: a cap over the crown with a side-swept fringe (Crop, Ponytail, Bun), a center part with hair to the shoulders (Long), a big sweep (Swoop); Ponytail peeks out on one side, Bun sits on top. Cap and visor bills face you as a thin band; headphones have a cup on each ear; sunglasses have two lenses; the cape shows only at the sides, ending at the shorts.
- **Spin wheel**: an ink rim (#2a2a2e) with 24 lights, nine slices with an icon and a small amount each (track oval for laps, gold coin for tokens, ochre bolt for 2x, red gift for an item), cream pegs at every edge, and a thin gold jackpot slice (14 degrees, 2% odds) with a cream star. The pointer is an ink teardrop with a gold pivot. The odds come from weights, never from slice size.
- **Upgrade pips**: one 6px dot per level under each upgrade. Levels 1-5 stone, 6-8 bronze #a8693a, 9-10 gold; empty levels are outlines at 55%.
- **Perks**: a 40px round icon (24px line icon, 1.75 stroke) per perk. Worn: olive fill, white icon. Earned: olive tint. Not earned: dashed outline, muted, with "To earn:" in place of the effect.
- **Gear (Part 4)**: a bottoms slot (free charcoal shorts; olive, heart, slate #3f4f5c and sand #c9b28f in the store). Beanie heart with a darker cuff and a cream pom; visor cream band with an olive bill; hoodie slate with a pocket, drawstrings and a hood bunched behind the neck; family jersey heart with a cream V collar, hem stripe and a 1; trail shoes olive on an ochre lugged sole; headphones ink with a gold cup, in head space; cape heart with a gold clasp, behind the body. Slate and sand are illustration-only, like the other game art colors.
- **Character parts**: 6 eyes (Round, Happy, Wide, Sleepy, Wink, Sparkle), 6 mouths (Smile, Grin, Calm, Oh, Beam, Smirk), 4 brows (Soft, Raised, Flat, Bold; Bold is 1.9 wide), optional freckles (6 dots, skin darkened twice, 75%). Build A has a straight torso; Build B narrows at the waist and flares at the hip, same shoulders. Heights scale the body around the feet (kid 0.8, teen 0.9, adult 1) and never the head. The builder shows face parts as close-up face swatches, 44px. A character name (up to 20) shows in muted text after the person's name, never in ochre.
- **Skins**: six from #f3d6bd to #5c3a25. **Hair**: six from #1f1a17 to #d9b46e, plus grey #8f8a84. A cheek dot uses the skin 18% darker.
- **Gear**: tees in olive #5c6f5d, heart #b05a48, stone #6b665e and ochre #9a6417; the sweater is heart with cream stitching; trainers white #f2efe8 or ink.
- **Frames**: olive #4f6150, heart #b05a48 with a small heart, laurel ochre #9a6417, gilded on the medallion gold rim gradient (#f6d77d to #8f6408).
- **Banners**: textures from Grounds, used only as banner art: contours, shippo, dunes, sunburst.
- **Tracks**: school is a rust lane #c98a5e with cream lines around grass #8fa77d; canyon, beach, city at night and the Moon each repaint the infield and sky.

### Chart palette (Trends only)
- **Series Ochre** `--viz-1` #9a6417 (4.9:1 on surface), **Track** `--viz-track` #efe0c2 with a `--viz-track-edge` #9a6417 outline, month ramp oldest to newest `--viz-month-1` #b8893f, `--viz-month-2` #9a6417, `--viz-month-3` #6b4510, gridlines `--viz-grid` #e1dcd3, marks and goal ticks `--viz-ink` #1c1b1a. Text never uses series colors.

### Neutral
- **Ink** `--foreground` #1c1b1a (15.3:1 on the page, 16.9:1 on surface).
- **Muted Ink** `--muted` #5e5a54 (6.1:1 on the page, 6.7:1 on surface, 5.9:1 on the done tint, 5.2:1 on chips).
- **Faint** `--faint` #878279: missed-day dots only, never text (3.4:1 on the page, 3.8:1 on surface).
- **Oatmeal Page** `--background` #f7f1e8, **Cream Surface** `--surface` #fffdf8, **Hairline** `--divider` #e1dcd3 (solid), **Segment Track** `--track` #ece4d6, **Upcoming** `--upcoming` #cfc9bf (dashed ring for days still to come, dashed outlines).
- Browser surfaces: `::selection` #e6dfd3 with #19191c text, `accent-color` and `caret-color` #4a4741, `themeColor` #f7f1e8.

### Named Rules
**The Olive Means Done Rule.** Olive appears only for a completed check-in, a met target, a positive change, or a prize.
**The No Red For Now Rule.** A month in progress is never shown as a red drop. It shows "on pace" or "behind pace" and a pace mark.
**The One Dark Action Rule.** Charcoal is the only filled action color. One primary button per view. Strava keeps its own orange.
**The Two Ledgers Rule.** Real numbers (check-ins, miles, Strava laps) are ink. Game numbers (tokens, prices, game laps) are ochre, and a token count always has a coin beside it. The two never share a number, and nothing in the game ever changes a real number. This is the one place text uses a series color.

## Typography

One font, loaded through `next/font/google` in `app/layout.tsx`, so it is downloaded at build time and served from our own site. (Until Nov 29, 2026 titles were Instrument Serif and body text was Hanken Grotesk.)

- **Font:** [Inter](https://fonts.google.com/specimen/Inter), a variable font (every weight in one file). Exposed as `--font-sans` and `--font-display`, with the system sans-serif stack as fallback.
- **Titles** use the class `font-display`: weight 600, letter spacing -0.02em, never below 18px.
- **Mono Font:** system monospace stack, kept as a token; the UI does not currently show code.

### Hierarchy
- **Display** (600, 2rem on phones, 2.25rem from 640px, line-height 1.1, tracking -0.02em): page titles. The sign-in headline runs larger (2.25rem on phones, up to 3.25rem on desktop).
- **Headline** (600, 1.25rem to 1.375rem): card and section titles ("Your goals", "Family", the Leaderboard month, the Trends report). The header family name is 1.125rem.
- **Title** (600, 1rem): goal names and people's names.
- **Body** (400, 0.875rem; 1rem in inputs on phones so iOS doesn't zoom): most text.
- **Label** (400, 0.75rem): weekday labels, legends, axis ticks, footer. Nothing smaller than 12px.

Numbers stay `tabular-nums`. Long text uses `text-pretty`; explanatory paragraphs cap at 60ch (about 80 characters).

## Layout

Phones and tablets: a single centered column, max width 56rem, 16px side gutter. Laptops (1024px and up): every page uses the whole window less a 32px margin each side, up to 96rem. Today and Goals put your goals on the left and the family on the right; Journey shows two maps across and three pictures across. Sign in and Setup stay narrow. Sections stack with 24px gaps. Phones get a fixed bottom tab bar (64px plus the safe-area inset); from 640px the five pages move into the header. Each family member gets their own tile or card (Today, Goals, Volume), with their circle in their own color, so people are easy to tell apart.

## Elevation & Depth

Flat. Depth comes from surface color steps (oatmeal page, cream card, then a tint) and 1px hairlines. Cards have a hairline border and no shadow. The active segment is a surface step with a hairline, not a lift. Exceptions, and only these: tooltips get a single soft warm shadow (`0 4px 12px rgb(28 27 26 / 0.08)`); the small celebration toast (charcoal, `shadow-lg`) and the big celebration's medallion (`drop-shadow-xl`) float over the page; sheets sit over a 45% black backdrop. No nested cards.

## Motion

Motion says "that worked" and "you are here". Since the Nov 30, 2026 "feel" release, pages also open with a short, quiet entrance. The allowed list:

| Motion | Where | Duration | Easing |
| --- | --- | --- | --- |
| Press | Buttons, the check-in row, nav links, segments dip to 97% while held (98% for the 64px check-in row). Disabled controls don't move. | 200ms | `--ease-out-expo` |
| Tile lift | The family tiles on Today. The whole tile opens that person's page. With a mouse it lifts 2px and its hairline darkens to stone-500; pressing it dips to 98%. Phones get the press only. No shadow, so the page stays flat. | 200ms | `--ease-out-expo` |
| Sliding pill | One pill slides between tabs (TabBar, TopNav) and segments (SegmentedNav). It slides the moment a tab is tapped, before the new page arrives (on the phone tab bar the icon and label turn white with it), is placed without animation on first render and on resize, and retargets from wherever it is on rapid taps. | 450ms | `--ease-spring` |
| Back to top | Tapping the phone tab you are already on glides the page back to the top (the native status-bar tap, which can't reach the page in the installed app). Already at the top, the tap reloads that page's default view. Reduced motion: it jumps. | browser smooth scroll | browser default |
| Check-in pop | The check mark lands after a tap. | 420ms | `--ease-out-expo` |
| Color changes | Hover, active tab label, done state. | 150 to 200ms | default |
| Rise | Cards fade up 8px when a page opens, staggered by 40 to 80ms. | 500ms | `--ease-out-expo` |
| Pulse draw | The family pulse line is revealed left to right once; a dot lands on each beat after the line passes. The "now" dot has a soft ring that breathes about once a second. | 1400ms, then 420ms per dot | ease in-out, `--ease-spring` |
| Workout heartbeat | "Today's workout" on a person's page. The heartbeat line is revealed left to right and slides one beat per heartbeat at the workout's real average heart rate (150 bpm = one beat every 400ms), with a small heart beating in time; it runs about six seconds, then rests. The bpm number fades in, then the workout's details. No heart rate recorded: one beat a second, and no number. No workout: three small beats that settle into a level stone line, drawn once, then one line of text. Reduced motion: no movement, and the details are simply there. | 1400ms reveal, about 6s of beats, 600ms fades (2600ms for the resting line) | linear (the beats), `--ease-out-expo` |
| Workout route | The map on "Today's workout". After the details fade in and the map is on screen, the route draws itself from start to finish at a steady speed with a dot at its head, over a faint line of the whole route, then stays. "Replay route" runs it again. The map itself does not move. Reduced motion: the whole route is there from the start and Replay is hidden. | 5s, after a 1.7s wait | linear |
| Grow | Progress bars, share bars, and journey bars grow from the left on load. | 700ms | `--ease-out-expo` |
| Day ring | The ring on "Your goals" fills as you check in. On the tap that finishes the day it turns olive and throws ten small specks, once. | 700ms fill, 900ms burst | `--ease-out-expo` |
| Cheer pop | The heart fills and pops when you cheer. | 420ms | `--ease-out-expo` |
| Prize reveal | Full screen. Each place slides up, its bar fills and its percent counts up; the winners' panel lands with confetti. | 600 to 1400ms per step | `--ease-out-expo` |
| Journey pictures | Each traveller (bear, runner, cougar, airplane, boat, rocket) moves along its path to where the family is, once, when the page or range changes. The runner keeps lapping and the airplane keeps circling. Animals bob, the flame flickers, stars twinkle, the map's car bounces and its boat rocks. Reduced motion jumps each picture to its last frame. | 2.8 to 3.4s travel | ease in-out |
| Podium | On the Leaderboard everyone stands on a light stage: first in the middle, then alternating left and right. Places 1 to 5 step down in height; sixth and lower share one step. The blocks rise from the floor, people step up from the lowest place to the highest, and the crown lands on first. Stage lights sway slowly. Medal colors (gold #d9b23c, silver #a9adb4, bronze #c0814a) ring the top three only. On phones the top five stand in one row and the rest in a second. Before anyone checks in that month the stage stays empty, with one line saying so. | 700ms each, staggered 140ms | `--ease-out-expo` |
| Race | On the Leaderboard each person's circle runs along its lane to their rate. | 1500ms, staggered 70ms | `--ease-out-expo` |
| Cheer burst | Tapping the heart: it swells and settles, and eight small hearts fly out. | 560ms pop, 900ms burst | `--ease-out-expo` |
| Goal rings | Each ring draws itself around when Goals opens. | 1100ms | `--ease-out-expo` |
| Trends | Monthly lines are revealed left to right; bubbles and chain links pop in; weekday columns grow from the floor; flames on live streaks flicker. | 480 to 1400ms | `--ease-out-expo`, `--ease-spring` |
| Journey surprises | Each Journey picture hides one, started by clicking a landmark or the traveller: fireworks on Everest, a record on the track, a roar from the cougar, a visitor past the globe, a whale in the Atlantic, a cow over the Moon. About 3 seconds each. The runner's legs swing, and the airplane turns to face the way it flies. | about 3s | mixed |
| Launch | The first page load of each day, on any page. Full screen on the page color, so it continues from the phone's own splash. A heartbeat line in the heart color (the Family pulse's beat shape) draws left to right across the middle of the screen, with one beat either side of center. The brand mark pops in where the line crosses the middle, as if it were the next beat; its check draws itself and throws one soft ripple, and "Family Health Tracker" rises word by word. The line and the name fade as the mark leaves. Then the mark flies up and lands exactly on the header's mark while the page fades in underneath (signed in, where the header has no mark, it fades in place). It plays on the first open of each day (the phone's own date); later opens that day skip it and show the page right away (Nate, Dec 6: it made every open feel slow). It is CSS, so it starts at first paint, and it never waits on data. Reduced motion: the line, mark and name are simply there for 700ms, then the screen fades. | 2.1s in all: 650ms line, 520ms pop, 420ms check, 750ms ripple, 550ms flight | `--ease-spring` (pop), `--ease-out-expo`, cubic-bezier(0.5, 0, 0.1, 1) (flight) |
| Login entrance | The login page, after Launch when that plays. The headline rises word by word from behind an invisible edge. Under it a small heartbeat line (three beats, the Family pulse in small), exactly as wide as the intro sentence, draws left to right once with a dot at its head. The intro sentence below is uncovered left to right at the same speed, so the dot seems to write it. The dot stops at the end with the same breathing ring as the Pulse. Then the sign-in card and the example week fade up (Rise). The example week fills in left to right, a beat per day, and one "today" ring gets its check. Once, never looping. Reduced motion: everything is in place, with the ring already checked and no breathing ring. | 650ms per word, 70ms apart; 1400ms line; 420ms per mark, 80ms per day; about 2.5s in all | `--ease-out-expo`, `--ease-spring` (marks) |
| Login crown | A crown in the Leaderboard's gold falls like a feather onto the sign-in card: it swings side to side, less each time, tipping into each swing. It comes to rest around the card's top right corner. The crown is drawn in two pieces, its back wall behind the card and its front band in front, so the corner pokes up through the ring. On landing it gives one small hop and throws eight small specks (gold, heart and olive) up and out, once. It only swings to the left of where it lands, so nothing crosses the edge of a phone screen. A hint that there are rankings inside. Decorative: hidden from screen readers. Reduced motion: the crown is simply resting on the corner, with no specks. | 2400ms fall, 900ms specks | ease in-out, `--ease-out-expo` (hop, specks) |
| Waiting spinner | The Sign in button while the server answers: a small ring turns beside "Signing in…". Hidden under reduced motion (the words still change). | 700ms a turn | linear |
| Photo in | A profile photo fades in over the initial as it loads, settling from 106%. | 400ms | `--ease-out-expo` |
| Face grid | Today for families of 9 or more. Faces pop in one after another (from 85%, 25ms apart, capped at 400ms). Each face's ring fills as that person checks in. | 420ms | `--ease-out-expo` |
| Sheet | A person's card from the face grid, and the home screen guide. Slides up from the bottom on phones; from 640px it fades up 16px from 98% in the middle. The backdrop fades in. Closes without animation. | 380ms in, 300ms backdrop | `--ease-out-expo`, ease-out |
| Install nudge | The home screen guide: the share icon and "Add" nudge up 4px like a tap, and the menu row glows (iOS blue #0a84ff, the one place that blue appears, because it mirrors Safari). Three times, then rest. | 1.4s, 3 times | ease in-out |
| Count goal fill | A count goal (pushups, reps) on Today: a soft wash slides across the pill as the day's number is reached. On the tap that reaches it, the circle glows out once and twelve specks (heart, olive, ochre) burst. | 700ms fill, 800ms glow, 900ms burst | `--ease-out-expo` |
| Big celebration | A big earned milestone (500 miles, a first 10K, a race finished), once, the next time you open Today. A charcoal scrim fades in, the medallion drops from above and flips into view, 36 confetti pieces burst up from behind it and tumble down, and the phone buzzes a short pattern. One tap anywhere closes it. Reduced motion: the badge fades in, no flip, no confetti. | 300ms scrim, 1100ms drop (150ms wait), 1900ms confetti | `--ease-out-expo`, cubic-bezier(0.2, 0.7, 0.4, 1) |
| Small celebration | A small milestone (100 miles, a 7-day streak): a charcoal toast slides up from the bottom, waits, and slides away. Reduced motion: it fades. | 4200ms in all | `--ease-out-expo` |
| Countdown flip | The days number on the countdown card flips down like an airport board when it changes since this phone last saw it. The ring around it fills as the day gets closer (last 60 days). Inside 24 hours it ticks hours, minutes and seconds. | 600ms flip, 700ms ring | `--ease-out-expo` |
| Race day | On the day, once the start time passes, a small heart beats twice, then rests, looping. Off under reduced motion. | 1400ms loop | ease in-out |
| Prize shine | The prize card on Today: past the 90% prize line the bar turns ochre and a soft light sweeps across it every few seconds, after it grows in. Reduced motion: the color stays, the sweep doesn't. | 2.8s loop, after 0.9s | ease in-out |
| Haptics | A short buzz on check-in, cheer, finishing the day, reaching a count goal, each reveal step, and celebrations (a longer pattern for a big one), on phones that support it (Android). | 8 to 120ms | n/a |
| Coin flight | Earning tokens (a check-in, a cheer, a spin, a refund): three coins arc from what you tapped up to the header's coin count, 60ms apart, and the count counts up as the first lands. Spending flies four coins the other way, from the count to what you bought. Reduced motion: no coins, the number just changes. | 650ms each, count-up 600ms | `--ease-out-expo` |
| Runner | Play, Track and the family track. Your character runs laps faster as your laps-an-hour rate grows (one lap takes 12 seconds, down to 5 at high rates). It is a bone rig: thighs, shins and arms swing on an 8-key stride (contact, down, pass, up for each leg), forearms bent, and the body dips 1.5px on each foot strike. The stride gets quicker on a sprint. Each family member's stride is offset by their id so nobody runs in lockstep, and runners off screen pause. Reduced motion: the runner holds the passing pose at its place on the lap. | 520ms a stride | linear (legs), ease in-out (arms, bob), linear (lap) |
| Blink | Every character blinks about every 4 seconds, offset per person. Off under reduced motion. | 4.2s loop, about 130ms closed | linear |
| Sprint | Tapping the track: the runner speeds up for about a second and speed lines flash behind it; the phone buzzes. Up to 200 taps a day. | 600ms lines | `--ease-out-expo` |
| Away laps | Play, Track: "While you were gone, your runner did 3.0 laps" rises in as a card when you come back after 30 minutes or more. | 500ms (Rise) | `--ease-out-expo` |
| Spin | Daily spin, unlocked by your first check-in. The server picks the prize first; the wheel turns four to six times and eases onto it while the pointer ticks at each peg, with a tiny buzz per tick. The prize line fades in under it. Reduced motion: the wheel jumps to the prize. | 4s, 120ms per tick | cubic-bezier(0.12, 0.8, 0.2, 1) |
| Wheel lights | The wheel's rim has 24 lights that take turns, odd then even. While the wheel turns they chase 4x faster. Reduced motion: all lit, still. | 1.2s loop, 0.3s while spinning | steps |
| Item sheet | Store: tapping an item eases its sheet up (the Sheet row's motion). | 380ms, 300ms backdrop | `--ease-out-expo`, ease-out |
| Rare tilt | Store: rare items lean toward the mouse up to 7 degrees with a soft white glare that follows it, and spring back when it leaves. Mouse and pen only, not touch. Off under reduced motion. | 100ms follow, 400ms return | `--ease-spring` (return) |
| Undo toast | After a purchase: a charcoal toast, "Headband is in your locker", with Undo. A coin-colored line under it drains over 5 seconds (paused on hover), then the toast slides away. | 5s | linear |
| Locker drop | Me tab: a Secret you just found bounces into its slot once. | 420ms | `--ease-spring` |
| Character breath | Me tab: your character, facing you, bobs 2px, slowly, like breathing. Arms hang 7 degrees out from the sides. | 3s loop | ease in-out |
| Character cheer | Coins land in the header chip: any character on screen hops and pumps both fists, mouth open (front view: both arms out to the sides, legs planted a little apart). Arms spread low and wide (lift 100 kid, 108 teen, 116 adult degrees) so fists clear the big head. | 1.6s, 400ms hop | custom ease-out hop; reduced motion holds the arms-up pose, no hop |
| Character victory | Every goal done today: the Me character (front view) holds both arms up and out, sways 2 degrees from the feet, and three gold sparkles twinkle around the head. | 2.4s loop | ease in-out |
| Cape ripple | A runner wearing the cape: it swings 14 to 22 degrees and skews 3 degrees from the shoulder clasp, twice per stride. Lifts 12 degrees on a cheer; still when standing. | half the stride | ease in-out |
| Hat drop and Shuffle | Me tab: putting on gear drops the character a few px and settles it. Shuffle flips through six random looks in half a second and lands on the last. Reduced motion: Shuffle lands at once. | 420ms drop, 85ms per flip | `--ease-spring` |
| Cannon | Easter egg: tap the family name in the header seven times quickly and confetti fires from it. | 1400ms | cubic-bezier(0.2, 0.7, 0.4, 1) |

- **Easing tokens** (in `app/globals.css`): `--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)` for presses and pops, `--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)` for sliding pills (it overshoots a little, then settles).
- **Durations:** 150 to 450ms for anything a tap causes.
- **Only `transform` and `opacity` animate** (plus plain color changes). Never width, height, top, left, or margin. The measured pills set their width in one step and slide with `transform`. Known exceptions in the code today: the count goal's wash animates `width`, the countdown and goal rings animate `stroke-dashoffset`, and the install glow animates `box-shadow`. Don't add more.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no press dip, no tile lift, no slide (the pill jumps to its place), no check-in pop. The global rule in `globals.css` sets every transition to 0ms.
- Adding a new motion means adding a row to this table first.

### Loading screens: removed
- Release 1 added a `loading.tsx` skeleton for each tab. They were removed on Nov 30, 2026: with a `loading.tsx` on the page, the page did not update after a Server Action (a check-in stayed on "saving", "Award prize" stayed on "Awarding…") until a reload. Don't add `loading.tsx` back without testing a check-in, a goal change, and the prize award on that page.

## Shapes

Full rounding on buttons, segments, chips, day dots, place badges, progress bars, and the nav pills. 28px on cards (32px from 640px). 24px on single-row cards added in Phase 1 and 2 (count goals, plans, moments, medal history, the countdown, the install card), which have 12 to 16px of padding. Sheets have 28px top corners on phones and 28px all round from 640px. 12px on everything that sits inside a card: inputs, the check-in button, alerts, empty states, the "not running" row, and the "Change this goal" panel.

### Named Rules
**The Concentric Rule.** When a rounded shape sits inside another with padding between them, outer radius = inner radius + padding. Cards have 16px of padding (20px from 640px) around 12px shapes, so cards are 28px (32px). The segmented track is 26px: a 22px pill plus 4px of padding. A card with no padding (the Family list) keeps the card radius and clips its dividers with `overflow-hidden`. Pills (`rounded-full`) are left alone.

## Components

### Header and navigation
- Header: page color with a 1px hairline under it. Family name in the title style (Inter 600), ink. "Sign out" in muted sans, 14px/500.
- Desktop (TopNav): muted text links; the current page is a charcoal pill with white text. Each link is a 44px target. One pill slides between the links (it measures the current link, since the links have different widths).
- Phone (TabBar): surface background, hairline on top, 64px plus the safe-area inset. The current tab is a charcoal pill holding its white icon and label. Six tabs: Today, Goals, Leaders (short for Leaderboard, which doesn't fit at this width), Trends, Volume, Journey, with 11px labels. One pill, a sixth of the bar wide, slides between them; the icon and label turn white over 200ms.
- Installed to the home screen, the header and tab bar pad themselves by the safe-area insets, and there is no scrollbar: `<body>` scrolls inside a still page with its bar hidden (`html[data-standalone]` in globals.css), because iPhone won't hide the page's own bar. Each new page starts at the top. In a browser tab nothing changes.
- Pages never zoom: no pinch, no double-tap zoom, no zoom-in on a focused text box (`touch-action: pan-x pan-y` on `<html>`, plus `maximumScale: 1` in `app/layout.tsx`). Only the maps pinch-zoom. A new zoomable view must opt back in with its own `touch-action`.

### Check-in button (CheckRow)
- One per goal on Today. 64px tall, full width, 12px radius. 40px circle on the left, title in the middle (with "5× a week" under it only when the goal's name doesn't already say how often), "Tap when done" ("Tap" on phones) or "Done / tap to undo" on the right.
- Idle: page-color fill, 1.5px hairline border, circle with a 2px stone ring. Done: olive tint fill, no border, circle filled olive with a white check, title and status in dark olive.
- Dips to 98% while held. Flips the moment it is tapped (optimistic), then the check lands with a 420ms ease-out "pop". The pop never plays on page load and is off under reduced motion.
- `aria-pressed` carries the state.

### Day dots
- This week, Sunday to Saturday, weekday label above (today labeled "Today"). Done: 24px olive circle with a white check. Today not yet: open 2px stone ring. Missed: faint 8px dot. Later this week: 1px dashed ring (#cfc9bf). Not running: blank. Each day has screen-reader text. The count beside it is "x of y this week".

### Buttons
- All pills. Each dips to 97% while held (see Motion). **Primary:** charcoal fill, white text, 48px tall. **Secondary:** transparent with a 1px stone border, ink text, 44px. **Quiet:** stone text only, cream hover, still 44px tall (e.g. "Mark yesterday done").

### Inputs
- 12px radius, 1px stone border on the cream surface, 44px tall, 16px text on phones. Focus: ink border plus the 2px focus outline.

### Segmented switcher (SegmentedNav)
- Report and month pickers. A pill track (#ece4d6) with pill segments; the active one is cream with a hairline border and `aria-current`. Links, so every view is a shareable URL. One cream pill slides to the active segment the moment it is tapped.

### Chips and badges
- Fully rounded. Olive tint with dark olive text for "All done today", "Prize winner", and "Target reached" (with a check) on Goals. The prize winner's place badge is solid olive with a white number; anyone above 90% before the prize is awarded is the olive tint; other places and neutral tags ("Ended", "Paused") are stone-200 with ink or muted text.

### Disclosure
- Every `<details>` uses the same 44px summary with a chevron that turns when open.

### Progress bar
- 10px tall, fully rounded. Track #e6dfd3, stone fill (#4a4741), olive at 100%. Optional pace mark: a thin dark line at "complete days ÷ days in the month" with a 1px cream outline, so it reads on the track and on the charcoal fill (the outline is 9.1:1 against the fill).

### Charts (Trends)
- Monthly: finished months are solid lines. From day 7 the month in progress is an open dot on a dashed step, placed where each person is on track to finish (rate so far ÷ share of the month counted), so a new month never reads as a drop. The top three at the right edge are full strength; the rest step back until pointed at. On phones the names sit under the chart.
- Plain HTML/CSS bars, no browser JavaScript, in the ochre ramp. Every mark is a 44px focusable target with a charcoal tooltip on hover, tap, and keyboard focus. Under each chart: the rows as a table, one tap away. The app does not show SQL.

### Volume
- One card for the chosen range. Each connected person is a section of that card, split by a hairline (no card inside the card). Their charts are all the same width, at least 20rem, filling the row: three across on a laptop, two on a tablet, stacked on phones. Sports: Run, Ride, Swim, Walk and hike, Pickleball. Each has the total as a large number, the count and moving time under it, then a column chart of distance over time.
- Columns: one per day (Week, Month), per week (3 mo, 6 mo), or per month (Year), oldest to newest, in the chart ochre. Each sport uses one scale for the whole family (the top value is labeled), so people can be compared by eye. Only some columns get a date label, so labels never touch.
- Every column is focusable with the same charcoal tooltip as Trends: the distance, then the period, count, and time.
- Runs, rides, and walks and hikes in miles, swims in yards, pickleball in hours on court (it has no real distance). The rows are one tap away as a table, like Trends.
- A sport a person did not do in the range gets no chart. Someone with nothing in the range shows one muted line.
- Each person is a `<details>` that starts open: tapping the name (a 44px summary with the chevron) folds them away. It stays folded while switching ranges.
- Totals only on this page. Each workout's details are on Today and on the person's page.

### Workout cards
- Hover cards use the charcoal tooltip (`Tip` with a `card`), 15rem wide: the workout's title in semibold, then one line of numbers ("Run · 5 mi · 40m · 152 bpm"), then the goal or the note. Several workouts are split by a hairline, newest first. They open on hover, on tap, and on keyboard focus, on the Pulse's beats, the 26-week grid's squares, and the arrow on each Today tile. On a phone the tile arrow's first tap shows the card and the second opens the page.
- A square in the 26-week grid that has a workout is a link: it opens that day in the workout card above ("Past workout", the date, and "Back to today"), with the same heartbeat and map. The day being shown gets a dark ring (`accent-900`). Squares with no workout stay hover cards only.
- "Today's workout" (person page): the heartbeat line with the bpm number beside it (under it on phones), then each workout: title, one muted line (sport, start time, goal), a map of the route (h-56, h-72 from `sm`; the Journey map's tiles, border, and radius), then the numbers as tint tiles (the deep dive's tile). The route is a heart line 4px wide over a faint stone line, drawn whole from start to finish, with a small dark dot at the start and the heart dot at the head. One finger scrolls the page, not the map. Everywhere else a route is a sketch with no map behind it.

### Medallions and the trophy case
- Earned automatically from Strava, reps, and streaks (sql/24), shown on profiles. Each sport has its own outline (run: milled coin, walk: hexagon, hike: pentagon, ride: cog, swim: wavy disc, strength: octagon, streak: sunburst, pace: stopwatch, lifetime and race: rosette). Colors are in Colors, Medallions.
- Text never crosses the inner ring: `layoutFace()` measures with Inter's real widths and shrinks the number first; the unit word is never smaller than 7.25 units, with short copy ("MI WALK", "FT UP", "10K"). Faces that can't fit fall back to shorter words.
- Medallions found in old history arrive together in one quiet Today card ("Nice" dismisses it), never as a celebration each.

### Celebrations
- Earned, never random: only milestones you crossed since you last opened Today, each played once. Big ones are full screen; small ones are a toast. See Motion.

### Countdown card
- Today, for your next big day: the days number inside a ring, the event's name, an ochre card inside 7 days, a live clock inside 24 hours, "Race day" with a beating heart on the day, and "How did it go?" with a time box after it, which goes into the trophy case.

### Prize card
- Today: this month's completion as a bar with a mark at the 90% prize line. It counts check-ins against the whole month's target, so it only climbs. Past the line it turns ochre and shines.

### Count goals (reps)
- A count goal (for example pushups) is a 64px pill like the check-in row, with a wash that fills toward the day's number, the week's dots under it, your numbers, and quick-add chips (44px, tabular). Challenges and standings sit in row cards (24px).

### Face grid and person sheet
- From 9 people, Today's Family section becomes a grid of faces with a ring per person and a check badge when done. Up to 6 pinned people keep their full card above the grid. Tapping a face opens their full card in a sheet.

### Workout plans
- Plan a walk or ride; family members tap to join. Plans show on Today as row cards. The first line reads like a sentence ("Family walk", "Ride with Katie", "Mom invited you to a ride").

### Home screen guide
- A row card on Today for anyone in a phone browser. iPhone opens a three-step sheet; Android opens the browser's install prompt. "Not now" hides it for 14 days on that device.

### Sign-in page (front door)
- Signed-out visitors land here, so it reads as the product's landing page. Desktop (lg+): large headline, one-line pitch, and an example board on the left; the sign-in card on the right, vertically centered. Phones: headline and pitch, then the form (above the fold at 390x664), then the example board.
- The example board reuses the day-dot marks, is `aria-hidden` and uses generic goal names only. No real names, stats, or quotes.
- Signed out, the header shows the brand mark (an olive circle with a white check: the app icon without its cream tile) beside "Family Health Tracker".

### Play (the game layer)
- Reached from the coin count in the header (ochre number, coin, pill, 36px). No seventh tab. Hidden until sql/26 has run.
- Three segments: **Track** (your runner, track picker, next unlock, the family track, the daily spin, upgrades, perks), **Store** ("This week" bento of four with one big tile, then everything; a "How you earned it" ledger beside it), **Me** (the character builder and locker, then the Secrets shelf).
- Store tiles are 24px row cards; owned items say "Owned" in olive. Buying is instant with a 5-second Undo, never "Are you sure?". A price you can't afford says "N more to go".
- Upgrades are one-tap rows: the price pill is ochre on the game tint when you can afford it, muted "N more" when you can't.
- Locked tracks are dashed chips with a lock and the lap count. Secrets not found are dashed cards with "???" and a hint.
- The character shows on Play, the family track and a person's page. A person's page shows their banner above their name and their frame around their photo; with no photo, their framed character head replaces the initial. Photos stay the default everywhere else.

### Icons and link card
- `app/icon.svg`: cream tile (#f7f1e8, the page color), olive circle (#4f6150), white check. The cream tile matches the app and stands out on dark and colored wallpapers. `app/apple-icon.png` and `app/favicon.ico` are rendered from it. `app/opengraph-image.png` is a 1200x630 screenshot of `design/link-card.html`.
- Install to home screen: `app/manifest.ts` (served as `/manifest.webmanifest`) names the app "Family Health Tracker" (short name "Family Health"), opens it standalone, and uses the page color #f7f1e8 for the splash and theme. Its icons are in `public/icons`, rendered from `app/icon.svg`: `icon-192.png`, `icon-512.png`, and `icon-maskable-512.png` (the cream fills the whole square and the mark stays inside the middle 80%, so Android can crop it to any shape). `appleWebApp` in `app/layout.tsx` does the same for iPhone. `proxy.ts` lets `.webmanifest` and `.png` load when signed out.

## Do's and Don'ts

- **Do** keep every control at least 44px tall and every label at least 12px.
- **Do** keep olive for completion only, and never show a month in progress as a decline.
- **Do** keep the table one tap away on Trends.
- **Do** keep titles in `font-display` (Inter 600, tight tracking) and don't add a second font.
- **Don't** add a second filled action color, or put a shadow on anything but a tooltip and the celebrations.
- **Don't** reduce or remove an animation on this list unless Nate asks. Calm means layout and color, not stillness.
- **Don't** add a chart, component, icon, or animation library. Icons are inline SVG on a 24px grid, 1.75 stroke.
- **Don't** nest cards, or use unicode glyphs as icons.
- **Don't** add motion that isn't on the allowed list in the Motion section. Every animation is switched off under `prefers-reduced-motion`.
- **Don't** borrow Oura's logo, photos, product names, or blue.
