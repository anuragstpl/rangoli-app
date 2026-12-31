# Daily Rangoli

A daily puzzle game for Android and iOS. Every day brings three new rangolis (morning, noon
and evening, small to large) drawn on a diamond of chalk dots. Trace every line of the pattern
in one unbroken stroke, without going over a line twice; drag back along your line to take it
back. Finish one and it blooms: every shape the lines enclose fills with coloured powder,
ring by ring from the middle, and marigold petals fall.

Play at least one a day to keep your streak. Stars from the daily puzzles and from the
endless garden of extra rangolis open new powder colours (Holi, Peacock, Lotus Pond, Diya
Night and more). Three free hints a day; a short video gives another.

Every rangoli is symmetric under the eight turns and flips of a square and is made from the
date (or the garden number) by the Rust core, as the sum of small closed shapes and their
mirror images, so every dot has an even number of lines and the whole pattern can always be
traced in one line that ends where it began. The core also checks drawings, gives hints
(including "take these back first"), keeps streaks, stars and colours.

Free, with ads from Google AdMob: a banner on the home screens only (never while drawing), an
optional video for an extra hint, and an occasional full-screen ad between puzzles (never in
the first three, at most every third).

Built with [Tauri 2](https://tauri.app): a Rust core shared by Android and iOS, and a
TypeScript interface drawn on a canvas.

## Layout

| Path | What |
| --- | --- |
| `crates/rangoli-core` | Puzzle generator (symmetric, always traceable), path checking, hints, stars, daily streaks, garden levels, colours, progress (with tests over 120 puzzles) |
| `src-tauri` | One `core` command into the Rust rules, and the progress file |
| `src/board.ts` | The board: floor, dots, guide lines, drawing and taking back, the hint line, the bloom (flood fill of enclosed shapes) and petals |
| `src/screens.ts` | Today, a puzzle, the garden, colours, settings |
| `src/kit` | Shared game kit: ads (banner, rewarded, interstitial pacing), sound, screens, loop |
| `plugins/mobilekit` | Native side (Kotlin/Swift): AdMob, safe-area insets, system bars, rating prompt |
| `scripts/smoke` | Emulator smoke test and store screenshot run |

## Build

```sh
npm ci
cargo test --manifest-path crates/rangoli-core/Cargo.toml
npm run tauri android build -- --debug --apk --target aarch64
```

## Privacy

See [PRIVACY.md](PRIVACY.md). No account, no permissions; progress stays on the phone.
