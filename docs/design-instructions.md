# Penny Profiles redesign: design instructions

Dec 14, 2026 · @Steve J

## Purpose and scope

Restyle and re-lay out the Penny Profiles front end to match the redesign canvas. This changes only the UI: `index.html`, `src/style.css` and the rendering and event code in `src/main.ts`. The generators in `src/core` and `src/countries`, `src/export.ts`, the persona data shape and every test stay as they are.

The redesign has four reference screens: desktop with a UK persona, desktop with a Japanese persona, the export drawer, and the phone view. Where this brief and the canvas disagree, this brief wins.

The redesign rests on four ideas:

- **Bank details first.** The account card holds the most-copied values in large copy tiles, placed above personal details.
- **Controls in one row.** Generation settings move from the left sidebar to a horizontal bar under the top bar. Recent personas move to a right-hand rail that can collapse.
- **Quieter rows.** A check passed is a small violet badge beside the label, not a separate line.
- **No cheque styling.** Drop the guilloche background, the green-grey card tint and the MICR band. All cards are plain white.

## Design tokens

Replace the `:root` block in `src/style.css` with these tokens and use only them. Green is for primary actions and selected states. Violet is only for "passes a check" and "copied". Amber is only for the test-data warning.

```css
:root {
  /* Surfaces */
  --ground: #F3F4F1;        /* page background */
  --surface: #FFFFFF;       /* cards, bars, drawer */
  --well: #F6F7F5;          /* copy tiles, address and ID blocks inside cards */

  /* Text */
  --ink: #15201C;           /* primary text */
  --ink-2: #4B5A54;         /* secondary text, field labels */
  --ink-3: #66736D;         /* row labels, minor meta (4.9:1 on white) */

  /* Lines */
  --line: #DCE2DE;          /* card borders, bar dividers */
  --line-soft: #E6EAE7;     /* rows inside cards, tile borders */
  --line-control: #CBD3CE;  /* inputs, buttons, segmented controls */

  /* Accent: green, actions and selection */
  --green: #1F5E48;
  --green-hover: #174A39;
  --green-wash: #E6F0EB;    /* country code chip, selected list item */
  --green-tint: #F2F7F4;    /* selected radio card */

  /* Stamp: violet, checks and copy feedback only */
  --stamp: #5A3E9E;
  --stamp-wash: #EEEAF7;

  /* Caution: test-data badge, Native-script notice */
  --caution: #7A4310;
  --caution-wash: #FBF0E2;
  --caution-line: #E8C79F;

  /* Type */
  --sans: 'Atkinson Hyperlegible Next', system-ui, sans-serif;
  --mono: 'Atkinson Hyperlegible Mono', ui-monospace, monospace;
  --cjk: 'Noto Sans JP', sans-serif;  /* any Japanese text */

  /* Radii */
  --r-control: 8px;
  --r-tile: 10px;
  --r-card: 12px;
  --r-account: 14px;
  --r-pill: 999px;

  /* Control height (also the minimum touch target) */
  --control-h: 44px;
}
```

Keep the existing `@fontsource` packages for Atkinson Hyperlegible Next (400, 600, 700) and Mono (400, 500). Add Noto Sans JP 400, 600 and 700 through `@fontsource/noto-sans-jp`, and use it only for Japanese text.

| Role | Size | Weight | Family | Notes |
| --- | --- | --- | --- | --- |
| Persona name (h1) | 40px (28px on phone) | 700 | sans | letter-spacing -0.02em, line-height 1.1 |
| Native-script name beside h1 | 30px | 600 | cjk or sans | colour ink-2 |
| Bank name (account card h2) | 20px | 700 | sans |  |
| Card titles (h2) | 16px | 700 | sans |  |
| Group labels (Domestic / International) | 12px | 700 | sans | uppercase, letter-spacing 0.08em, ink-2 |
| Body and values | 15px | 400 | sans | line-height 1.45 |
| Field labels | 12.5–13px | 600 | sans | ink-2 |
| Row labels in cards | 12.5px | 400 | sans | ink-3 |
| Copy-tile values | 20px (17px on phone; IBAN 15px on phone) | 500 | mono | letter-spacing 0.02em |
| Identity numbers | 18px | 500 | mono | letter-spacing 0.03em |
| Check badge | 12px | 600 | sans | stamp on stamp-wash |

Spacing runs on 4px steps. Use 8px between tiles, 16px between cards, 24px between page sections, 28px card padding inside the account card and 18–20px in other cards, and 32px side padding on desktop.

## Page layout and breakpoints

The page stacks top to bottom: top bar, generator bar, then the main area. The top and generator bars run full width with a white background and a bottom border. Their content, and the main area, sit in a centred container with `max-width: 1360px` and 32px side padding.

1. **Top bar** (about 68px): wordmark and test-data badge on the left. On the right are a Recent button (only when the rail is collapsed) and Export a batch.
2. **Generator bar**: one wrapping flex row, `align-items: flex-end`, 12px gap. It holds Country, Bank, Gender, Age, Seed and Generate, in that order.
3. **Main area**: a wrapping flex row with a 32px gap.
   - Content column: `flex: 999 1 640px; min-width: 0`. It holds the persona header, then the account card, then a three-column grid of detail cards (`repeat(3, minmax(0, 1fr))`, 16px gap, `align-items: start`).
   - Recent rail: `flex: 1 1 280px; max-width: 320px`. When the rail is collapsed it is not rendered, and the content column takes the full width.

Inside the account card, the Domestic and International groups sit in a two-column grid with a 24px gap. When a group has more than two tiles, lay its tiles out in a two-column grid with an 8px gap. The Japanese persona is the reference for this.

| Width | Change |
| --- | --- |
| 1080px and below | Detail cards go to one column. The rail wraps below the content. |
| 900px and below | Domestic and International groups stack. |
| 760px and below | Phone layout (see Phone layout). |

Use fluid units and let rows wrap. Nothing should need horizontal scrolling at 390px wide.

## Components

Every control is at least 44px tall, except the address-format toggle, which is 36px. Icons are inline stroke SVGs (1.8px stroke, 18px, `currentColor`), never emoji. The current country dropdown uses flag emoji. Replace them with a two-letter country code chip.

### Top bar

- **Wordmark:** a 30px green circle with a white "P", then "Penny Profiles" at 18px, weight 700.
- **Test-data badge:** a pill in caution-wash with a 1px caution-line border and caution text at 12.5px, weight 600. It has a warning-triangle icon and reads "Test data only. Every person here is fictional." It replaces the current disclaimer paragraph.
- **Right side:** Export a batch, a secondary button with a download icon. When the rail is collapsed, a Recent button with a clock icon and a count pill in green-wash sits before it.

### Generator bar

Each field has a 12.5px, weight 600, ink-2 label above it with a 6px gap. Inputs are 44px tall with a 1px line-control border, an 8px radius and a white background.

- **Country:** a 260px combobox button (`aria-haspopup="listbox"`). It shows a code chip (mono 12px in green-wash with green text, 4px radius), the country name, the currency in ink-3 and a chevron. When open, it shows a search field above the list, grouped by the existing `group` values. Matches are by name, code or currency.
- **Bank:** a 200px native `<select>` with `appearance: none` and a positioned chevron SVG. The first option is "Any bank".
- **Gender:** a segmented control with options Any, Female and Male (see Segmented control).
- **Age:** two 64px number inputs with "to" between them, labelled "Minimum age" and "Maximum age" for screen readers.
- **Seed:** a 140px mono text input with the placeholder "Random".
- **Generate:** the primary button: green, white text, weight 700, with a refresh icon and a `<kbd>G</kbd>` hint on a 18%-white background.

The Latin-script toggle leaves this bar. It becomes the Script control in the persona header, because it only changes how the persona is shown.

### Segmented control

A 44px container with a ground background, a 1px line-control border, an 8px radius, 3px padding and a 2px gap. Its options are `<button aria-pressed>` elements. The selected one has a white background, a 6px radius, `box-shadow: 0 1px 2px rgba(21,32,28,.12)` and weight 600. Unselected options are transparent with ink-2 text. Use it for Gender, Script (Native / Latin) and Address format (As written / ISO 20022, 36px tall).

### Persona header

- **Meta line:** the country code chip, the country name, a "/" in #A3AEA9, then "Seed" and the number in mono, all at 13px in ink-2.
- **Name:** an h1. When the persona has a native-script name, it sits on the same baseline 18px to the right, at 30px, weight 600, in ink-2, with the correct `lang`.
- **Facts line:** gender, age, date of birth written in full, and nationality, separated by " · " at 15px in ink-2. Add "Family name first" when the country orders names that way.
- **Actions, on the right:** Copy link, Copy JSON and the Script segmented control (Native / Latin, shown only when the persona has native-script values).

### Account card

A white card with a 1px line border, a 14px radius and 24px/28px padding (28px at the bottom).

- **Header row**, with a 20px bottom padding and a 1px line-soft divider:
  - Left: a 44px bank icon (a building-columns stroke icon in green on green-wash, 10px radius). Next to it are the bank name as an h2 and a 13.5px ink-2 subline, "\<CURRENCY> account · \<Country>". When a native bank name exists, it goes after the h2 text at 16px, weight 400, in ink-2.
  - Right: an account-holder block in a well background with a line-soft border and a 10px radius. It holds a 12px label, the holder name in mono at 16px (cjk at 17px when native) and a copy button. When `accountHolderLatin` exists, show it below in mono at 12.5px.
- **Body:** two groups titled "Domestic payments" and "International payments", built from `bank.domestic` and `bank.international`. Show `bank.extras` as a third group, "Cards and aliases", when it has items.

### Copy tile

Used for every bank identifier.

- A flex row, space-between, with a 12px gap and padding of 10px 6px 10px 16px. It has a well background, a 1px line-soft border and a 10px radius.
- **Left:** the label (13px, weight 600, ink-2), followed by any native-language term in cjk at weight 400. If the field has a `check`, a check badge sits inline after the label with an 8px gap. Below the label is the value (mono 20px, weight 500). Values with no digits that aren't code-like, such as "Ordinary" or a branch name, use sans at 17–18px, weight 600.
- **Right:** a 44×44 icon button with a copy icon in ink-2 and an `aria-label` of "Copy \<label>".
- **Copied state (700ms):** the tile gets a white background, a 1px stamp border and `box-shadow: 0 0 0 3px var(--stamp-wash)`. The button becomes a filled stamp pill reading "✓ Copied". Also show the existing toast.
- **Not-applicable value** (it starts with "Not used"): a transparent background, a 1px dashed line-control border, the label in ink-2 and the value as plain 15px ink-2 text. It has no copy button and isn't focusable.

### Check badge

An inline-flex pill with 1px 8px padding, a full radius, a stamp-wash background and stamp text at 12px, weight 600. It holds a 12px check icon (3px stroke) and the `check` text. It replaces the current `.verified` line and the "✓ " pseudo-element.

### Detail cards

Three white cards with a 1px line border, a 12px radius, 18px/20px padding and a 16px title.

- **Personal details:** a `<dl>`. Each row has 9px vertical padding and a 1px line-soft divider, with no divider after the last row. The label is 12.5px ink-3 and the value is 15px below it. Dates and phone numbers use mono. Emails use `overflow-wrap: anywhere`. Every value can be clicked to copy.
- **Address:** a header row with the title and the As written / ISO 20022 toggle.
  - *As written:* the address lines in a well block (8px radius, 12px/14px padding, line-height 1.6, `white-space: pre-line`). Native lines go in a second well block below, with the right `lang`. Below them is a full-width secondary Copy address button.
  - *ISO 20022:* a 12.5px ink-2 caption, "PostalAddress24, CBPR+ character set". Then a two-column `<dl>` in a well block with mono 12.5px ink-3 tags and 15px values, divided by line-soft rules. Below it is a Copy XML button with a code icon.
- **Identity documents:** each document is a well block holding the label (with any native term), the value in mono at 18px, and its check badge below. When Native script is on and the persona has native values, add a caution-coloured notice: "Native script on. Switch to Latin to romanise names, the branch and the address for systems that only take ASCII." On the UK screen this space holds the hint "Click any value on this page to copy it. Ticks name the rule the value is built to pass."

### Recent rail

A white card. Its header has "Recent" (16px, 700) and a text-style Clear button. Below is an `<ol>` of up to 25 items. Each item is a full-width button at least 48px tall, with 6px/10px padding and an 8px radius. It holds a code chip, the name at 14.5px and the seed in mono 12px ink-3. The current persona has `aria-current="true"`, a green-wash background and a semibold name. Clear empties the history.

Below the list is a Keyboard card with a 1px dashed line-control border and a transparent background. It lists the shortcuts in a two-column grid, with `<kbd>` keys in white boxes that have a 2px bottom border.

### Export drawer

The export settings leave the sidebar and open in a 560px drawer on the right (`role="dialog"`, `aria-modal`). A scrim of rgba(21,32,28,.45) covers the page, and the drawer has the shadow `-12px 0 40px rgba(21,32,28,.18)`.

- **Header:** "Export a batch" (20px, 700), the subline "Uses the filters you have set. Every persona gets a fresh seed." and a close button.
- **How many:** a number input with quick-pick pills for 10, 100, 1,000 and "5,000 max". The selected pill has a green border on green-wash.
- **Countries:** two radio cards, "\<Country> only: keeps your bank choice" and "All 42 countries: in turn, any bank". Use the real count from `COUNTRIES.length`. A line below lists the other filters that apply (gender, age range and script).
- **Format:** radio cards for CSV ("One row each, opens in Excel with every script intact") and JSON ("Full persona objects, as Copy JSON gives"). The selected card has a 1.5px green border on green-tint.
- **Preview:** the first 5 rows of the batch the download will contain, as a plain `<table>` with Name and bank, Country code, and Account columns. The account column shows the IBAN, or the main domestic identifier when no IBAN applies. Generate the preview with the same seeds the download will use, so they match.
- **Footer:** Cancel and a primary button reading "Download \<n> as \<CSV|JSON>".

Close the drawer on Escape, on a scrim click, or with the close button, and return focus to the Export button.

## Behaviour, keyboard and state

All current behaviour stays: seeded generation, the URL hash, history in localStorage, click-to-copy with drag-select left alone, the toast, and batch CSV/JSON export. These are the additions and changes.

| Key | Action | Notes |
| --- | --- | --- |
| G | Generate a new persona | Same as submitting the generator form |
| / | Open the country search | Focuses the combobox's search field |
| J | Copy JSON | Same as the Copy JSON button |
| 1–4 | Copy account fields in order | 1 = first domestic tile, counting across Domestic then International |
| Escape | Close the country list or export drawer |  |

Shortcuts don't fire while focus is in an input, select, textarea or contenteditable element, or when a modifier key is held. Listen on `document` and leave the browser's own shortcuts alone.

- **Copy link:** copies `location.href`, which carries the `#CODE-SEED[-bank]` hash already.
- **Script control:** reuses the existing `latinOnly` state and `penny-profiles.latinOnly` key. Hide it when the persona has no native values.
- **Address format:** keeps the existing `penny-profiles.addressView` key.
- **Rail collapsed or open:** store it under a new key, `penny-profiles.railOpen`. By default the rail is open at 1280px and wider and collapsed below that.
- **Country combobox:** arrow keys move through the options and Enter selects. Typing filters the list. Choosing a country refills the banks and generates, as the current change handler does.
- **Export drawer:** it remembers count, scope and format for the session, and traps focus while open.
- **Copy feedback:** keep the 700ms `.copied` state and the 1.4s toast. Honour `prefers-reduced-motion`.

## Phone layout

At 760px and below, the bank details come first, the other details fold away, and the main actions stay within thumb reach.

1. **Header** (56px): the 26px wordmark circle, "Penny Profiles" at 16px and a short "Test data" caution pill. On the right is a 44px Recent icon button, which opens the history as a full-screen sheet.
2. **Filter row** (white, bottom border): the country combobox fills the width, with a 44px Filters icon button beside it. That button opens a sheet holding Bank, Gender, Age and Seed.
3. **Persona header:** the seed line, the name at 28px and a short facts line (gender, age, nationality).
4. **Account card** (12px padding): the bank row, with a 36px icon and the holder name under the bank name. Below it, every tile is stacked in a single column, with 17px values and 15px for the IBAN so it stays on one line. Shorten the check badges ("Modulus", "mod 97").
5. **More details:** Personal details, Address and Identity documents become 52px disclosure rows (`aria-expanded`). Each row shows a short preview on the right, such as "DOB, phone, email", the town and postcode, or the ID type. Opening a row expands its card content in place.
6. **Bottom action bar**, fixed to the bottom: Copy JSON as a 48px secondary button, and Generate another as a flex-1 primary button. Add bottom padding to the page so the last row stays visible above the bar.

Export a batch moves into the Recent sheet's footer on phones.

## Accessibility and content rules

Every interactive element is a real `<button>`, `<a>`, `<input>` or `<select>` with a label. Replace the current `role="button" tabindex="0"` spans with real buttons wherever a value is copyable.

- **Focus:** keep `:focus-visible { outline: 2px solid var(--stamp); outline-offset: 2px }` on every control and tile.
- **Contrast:** text is at least 4.5:1. ink-3 on white is the lightest text allowed. Don't put ink-3 on well or ground for body text.
- **Icon-only buttons** get an `aria-label` that names the field ("Copy IBAN"). Decorative SVGs get `aria-hidden="true"`.
- **Live regions:** the persona section keeps `aria-live="polite"`, and the toast keeps `role="status"`.
- **Selected states** use `aria-pressed` (segmented controls), `aria-current` (the history item) and `aria-expanded` (rail, disclosures and drawer trigger).
- **Language and direction:** put `lang` on every native-script value (`ja`, `zh`, `ko`, `ar`, `he`, `ru`, `uk`, `fa` and so on) and keep `dir="auto"` on values that may be right-to-left.
- **Not-applicable values** (starting "Not used") are never copyable and never take mono.
- **Copy wording:** labels come straight from each `Field.label`. Don't invent field names. Only the account card header and the export subline use new copy, and that copy is given in this brief.
- **No emoji** anywhere in the UI, flags included.

## Implementation notes and acceptance checklist

Work in small steps and keep `npm test` and `npm run typecheck` passing after each one.

| File | Change |
| --- | --- |
| `index.html` | Replace the masthead and `aside.controls` with the top bar, generator bar, main wrapper, rail and export drawer markup. Keep every existing element id the code reads (`country`, `gender`, `bank`, `minAge`, `maxAge`, `seed`, `latinOnly`, `batchCount`, `batchScope`, `exportCsv`, `exportJson`, `history`, `persona`, `toast`) or update `main.ts` to match. |
| `src/style.css` | Rewrite it on the tokens above. Delete `.slip`, `.slip-*`, `.micr`, `.micr-part`, `.transit`, `.ledgers`, `.column-title`, `.verified` and the guilloche data URI. |
| `src/main.ts` | Split `render()` into small functions: `personaHeader`, `accountCard`, `copyTile`, `detailsCard`, `addressCard` and `identityCard`. Remove `micrLine` and `TRANSIT`. Add the combobox, drawer, rail toggle and keyboard handlers. Keep `esc()` on every interpolated value. |
| `package.json` | Add `@fontsource/noto-sans-jp`. |

The `looksLikeCode` heuristic still decides mono versus sans for values. Use the `check` field on each `Field` for the badge.

Before you call it done, check every item:

- [ ] Nothing of the cheque styling is left: no guilloche, MICR band, tinted account card or transit glyphs.
- [ ] The desktop page matches the canvas at 1440px for a UK persona and a Japanese persona.
- [ ] Every bank identifier is a copy tile. Each check shows as an inline violet badge.
- [ ] "Not used" values render as dashed, non-copyable tiles.
- [ ] The Latin-only option is now the Script control in the persona header and still persists.
- [ ] The export drawer opens from the top bar, previews 5 rows and downloads the same batch it previews.
- [ ] The rail collapses and expands, and the choice persists.
- [ ] The G, /, J, 1–4 and Escape shortcuts work and don't fire while typing.
- [ ] The layout has no horizontal scroll at 390px, and the phone bottom bar never covers content.
- [ ] All controls can be reached by keyboard with a visible focus ring, and all text meets 4.5:1.
- [ ] No emoji remain in the UI.
- [ ] `npm test`, `npm run typecheck` and `npm run build` all pass.
