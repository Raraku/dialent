---
name: Warm Editorial Quietude
colors:
  surface: '#f7f9ff'
  surface-dim: '#d1dbe8'
  surface-bright: '#f7f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#edf4ff'
  surface-container: '#e4effd'
  surface-container-high: '#dfe9f7'
  surface-container-highest: '#d9e3f1'
  on-surface: '#121d26'
  on-surface-variant: '#404944'
  inverse-surface: '#27313c'
  inverse-on-surface: '#e8f2ff'
  outline: '#707974'
  outline-variant: '#bfc9c3'
  surface-tint: '#316856'
  primary: '#054535'
  on-primary: '#ffffff'
  primary-container: '#255d4b'
  on-primary-container: '#9ad4bd'
  inverse-primary: '#99d2bc'
  secondary: '#52606d'
  on-secondary: '#ffffff'
  secondary-container: '#d5e4f4'
  on-secondary-container: '#586673'
  tertiary: '#781418'
  on-tertiary: '#ffffff'
  tertiary-container: '#982c2c'
  on-tertiary-container: '#ffb4af'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#b5efd7'
  primary-fixed-dim: '#99d2bc'
  on-primary-fixed: '#002117'
  on-primary-fixed-variant: '#15503f'
  secondary-fixed: '#d5e4f4'
  secondary-fixed-dim: '#bac8d7'
  on-secondary-fixed: '#0f1d28'
  on-secondary-fixed-variant: '#3a4855'
  tertiary-fixed: '#ffdad7'
  tertiary-fixed-dim: '#ffb3ae'
  on-tertiary-fixed: '#410005'
  on-tertiary-fixed-variant: '#871f21'
  background: '#f7f9ff'
  on-background: '#121d26'
  surface-variant: '#d9e3f1'
typography:
  display:
    fontFamily: Newsreader
    fontSize: 38px
    fontWeight: '400'
    lineHeight: 46px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Newsreader
    fontSize: 30px
    fontWeight: '400'
    lineHeight: 38px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: '500'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Newsreader
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
  body-lg:
    fontFamily: Inter
    fontSize: 17px
    fontWeight: '400'
    lineHeight: 26px
    letterSpacing: -0.01em
  body-md:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  label-lg:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: -0.005em
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.25rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1.25rem
  space-xl: 2rem
---

## Brand & Style
The brand personality is intellectual, intimate, and deeply respectful. Designed as an anti-dopaminergic conversational sanctuary, the interface treats dialogue as an intentional practice rather than an addictive loop. Visual noise, aggressive gamification mechanics (streaks, badges, arbitrary XP counters), and jarring alerts are systematically eliminated. 

The aesthetic fuses modern literary editorial layout with native iOS precision. It leans into tactile minimalism, warm physical paper metaphors, and calm structure. The user experience evokes the serene ambiance of an archival reading room or a private correspondence journal: measured typography, generous negative space, intentional interactions, and unhurried feedback rhythms.

## Colors
The palette centers on warm, low-fatigue natural substrates and deep organic tones:
- **Canvas (`#F7F6F2`)**: Warm, unbleached paper tone providing the foundational base across all screens.
- **Surface (`#FFFFFF`)**: Crisp sheet white for cards, elevated sheets, and isolated dialogue cards.
- **Primary Text (`#1F2933`)**: Deep charcoal slate, balancing high contrast against canvas and white surfaces without harshness.
- **Secondary Text (`#52606D`)**: Soft muted slate for secondary meta-information, timestamps, and contextual captions.
- **Primary Action Fill (`#255D4B`)**: Deep pine forest green representing stability, quiet thought, and decisive affirmative interaction.
- **Subtle Borders & Accents (`#E5E9E6` and `#D8DFDB`)**: Soft stone hair-lines separating content tiers and establishing crisp structure without visual weight.
- **Critical / Error (`#9C2F2F`)**: Muted madder red reserved strictly for non-recoverable interruptions, audio disconnects, or destructive resets.

## Typography
Typography is structured around a deliberate dual-system hierarchy:
- **Literary Voice (Newsreader)**: Applied to conversational openings, thought headers, reflective inquiries, and prompt statements. Its humanist proportions and classical optical sizing lend literary weight and intimacy to spoken-word transcription and session framing.
- **Functional Interface (Inter)**: Emulates clean iOS system sans typography, handling system chrome, actionable buttons, operational statuses, audio timers, and transcript secondary metadata. Ensures effortless optical scanability and legibility in motion.

## Layout & Spacing
This design system employs an editorial single-column mobile-first flow built with strict vertical cadence.
- **Vertical Flow**: Baseline alignment adheres to an 8pt conceptual grid, utilizing 4pt steps for micro-spacing inside compact status tags and segmented buttons.
- **Margins & Safe Zones**: Canvas side margins are anchored at `1.25rem` (20px), ensuring conversational cards breathe naturally against physical device edges.
- **Comfortable Padding**: Content modules and tactile touchplates maintain relaxed internal padding (`1.25rem` horizontal, `1rem` vertical) to prevent cramped text blocks and support uninterrupted reading.

## Elevation & Depth
Depth is created through physical paper stacking and subtle tonal containment rather than aggressive, theatrical drop shadows:
- **Flat Ground**: The canvas (`#F7F6F2`) acts as the warm wooden desk or base surface.
- **Sheet Elevation**: Cards and interactive panels sit directly on the ground using crisp `#FFFFFF` surfaces bounded by a single 1px hairline border (`#E5E9E6`).
- **Tactile Floating Layer**: Floating action bars and audio pill controls employ a gentle ambient shadow: `0 4px 16px rgba(31, 41, 51, 0.05)`, combined with a 1px border (`#D8DFDB`) to give the physical presence of a stationery card resting lightly upon paper.
- **Pressed Feedback**: Taps do not cause dramatic dimensional scaling; elements subtly darken the background fill or shift border tone to `#D8DFDB` alongside native haptic feedback.

## Shapes
Geometry is disciplined, approachable, and tactile:
- Standard surface cards, session panels, and modal containers strictly use a radius of `12px` (`0.75rem`), conveying soft precision without bubble-like roundness.
- Operational controls, intent segment pickers, and audio interaction nodes utilize fully rounded continuous pills (`9999px`) to emphasize touch affordances.
- Divider rules and hairline borders remain sharp 1px strokes.

## Components

### Audio Controls & Tactile Nodes
- **Master Audio Controller**: A prominent, circular 64px button anchored in bottom screen space. Features a solid `#255D4B` fill with high-contrast `#FFFFFF` iconography. Encased in a subtle, concentric pulse boundary (`#255D4B` at 12% opacity) during live streaming.
- **Waveform & Scrubbing**: Rendered using warm, muted bars (`#D8DFDB`) that transition dynamically to `#255D4B` upon playback activation. Minimum target height of 48px to allow effortless finger scrubbing.

### State Badges
- Display conversation status (e.g., *Listening*, *Responding*, *Speaking*, *Paused*) with a 24px height pill, 8px horizontal padding, and a 6px status dot.
  - **Listening**: `#F7F6F2` background, `#255D4B` border and dot with slow 2s breathing opacity.
  - **Responding**: `#F7F6F2` background, `#52606D` text and oscillating dot animation.
  - **Speaking**: `#255D4B` background with `#FFFFFF` text and white animated audio meters.
  - **Paused**: `#FFFFFF` background, `#52606D` text, 1px `#D8DFDB` border.

### Segmented Controls (Intent Selector)
- Designed for mode selection (*Build*, *Refresh*, *Prepare*).
- Built on a continuous pill trough with a `#E5E9E6` background and 4px internal padding.
- Selected thumb is an extruded `#FFFFFF` pill with a faint `0 2px 4px rgba(31, 41, 51, 0.06)` shadow and deep `#1F2933` text; inactive segments display `#52606D` text. Minimum touch target height is 48px.

### Cards & Dialogue Sheets
- Structured on `#FFFFFF` surfaces with a 12px border radius and a 1px `#E5E9E6` hairline stroke.
- Generous internal padding (20px). Headers incorporate `headline-md` serif typography paired with `body-md` system sans conversational transcripts.

### Action Buttons
- **Primary**: Solid `#255D4B` fill, `#FFFFFF` text, 48px height, 12px radius or full pill depending on context, centered with `label-lg` typography.
- **Secondary / Ghost**: `#FFFFFF` surface with 1px `#D8DFDB` border, `#1F2933` label text, providing equal physical presence without visual dominance.

### Input Fields & Transcription Areas
- Inset `#FFFFFF` fields framed with a 1px `#D8DFDB` border, shifting smoothly to a 1.5px `#255D4B` focus stroke. No loud focus rings or drop glows. Placeholder text utilizes `#52606D` at 70% opacity.