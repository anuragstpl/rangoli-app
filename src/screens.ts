// Screens: today (three puzzles, the streak, a bloomed rangoli), a puzzle, the garden of
// endless puzzles, colours, settings.
import { afterRound } from "./kit/adplan";
import { core } from "./kit/core";
import { icon } from "./kit/icons";
import { rewardedReady, showRewarded } from "./kit/native";
import { askIfDue, noteGoodMoment } from "./kit/review";
import { settingsScreen } from "./kit/settings";
import { sfx, vibrate } from "./kit/sound";
import { go, h, toast, wait, type Screen } from "./kit/ui";
import { Board, type Puzzle } from "./board";

const S = (d: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ic = {
  star: `<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2 6.1 20.4l1.3-6.5L2.5 9.3l6.6-.8z" fill="currentColor" stroke="#7a4b12" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  fire: `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3-1-6 1-9z" fill="#FF7A1A" stroke="#C2410C" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  bulb: S('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>', 20),
  restart: S('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', 20),
  garden: S('<path d="M12 21V11M12 11c-3 0-5-2-5-5 3 0 5 2 5 5zM12 11c3 0 5-2 5-5-3 0-5 2-5 5zM5 21h14"/>', 20),
  palette: S('<path d="M12 3a9 9 0 1 0 0 18c1 0 2-.8 2-2 0-1.4-1.2-1.6-1.2-3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>', 20),
  sun: S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>', 22),
  noon: S('<circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>', 22),
  moon: S('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>', 22),
};

const PRIVACY = "https://anuragstpl.github.io/rangoli/privacy/";
const TIERS = [
  { name: "Morning", note: "Small", icon: ic.sun },
  { name: "Noon", note: "Medium", icon: ic.noon },
  { name: "Evening", note: "Large", icon: ic.moon },
];

interface PaletteInfo {
  id: number;
  name: string;
  colors: string[];
  unlocked: boolean;
  need: string;
}
interface State {
  level: number;
  garden: number[];
  stars: number;
  today: { stars: number[]; secs: number[] };
  streak: number;
  bestStreak: number;
  hints: number;
  palette: number;
  palettes: PaletteInfo[];
  recent: number[];
  drawn: number;
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const state = () => core<State>("state", { today: today() });
const colours = (st: State) => (st.palettes.find((p) => p.id === st.palette) ?? st.palettes[0]).colors;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
const starRow = (n: number, max = 3) => h("span", { class: "mini-stars" }, "★".repeat(n), h("i", {}, "★".repeat(max - n)));
const backRow = (title: string, back: () => void, extra?: HTMLElement | null) =>
  h("div", { class: "row", style: { marginBottom: "14px" } }, h("button", { class: "icon-btn", "aria-label": "Back", html: icon.back, onclick: back }), h("h2", { class: "grow" }, title), extra ?? null);

// ---- today --------------------------------------------------------------------------------

export function titleScreen(): Screen {
  let show: Board | null = null;
  return {
    banner: true,
    render() {
      return h("div", { class: "screen home" },
        h("div", { class: "home-top" },
          h("div", { class: "logo" }, h("span", { class: "l1" }, "Daily"), h("span", { class: "l2" }, "Rangoli")),
          h("div", { class: "grow" }),
          h("button", { class: "icon-btn glass", "aria-label": "Settings", html: icon.gear, onclick: () => go(settings()) }),
        ),
        h("div", { class: "show" }, h("canvas", { id: "show" })),
        h("div", { id: "home-body" }),
      );
    },
    async mounted(root) {
      const st = await state();
      const body = root.querySelector("#home-body")!;
      const cards = TIERS.map((t, i) => {
        const s = st.today.stars[i];
        return h("button", { class: `day-card ${s ? "done" : ""}`, id: `tier-${i}`, onclick: () => go(puzzleScreen({ date: today(), tier: i })) },
          h("span", { class: "tier-icon", html: t.icon }),
          h("b", {}, t.name),
          h("small", {}, s ? fmt(st.today.secs[i]) : t.note),
          s ? starRow(s) : h("span", { class: "play-chip" }, "Play"),
        );
      });
      const doneToday = st.today.stars.filter((x) => x > 0).length;
      body.append(
        h("div", { class: "today-head" },
          h("h3", {}, doneToday === 3 ? "Today's rangoli is complete" : "Today's three"),
          h("span", { class: `streak ${st.streak ? "on" : ""}` }, h("span", { html: ic.fire }), h("b", {}, String(st.streak))),
        ),
        h("div", { class: "day-cards" }, cards),
        h("div", { class: "recent", "aria-label": "Last two weeks" }, st.recent.map((n, i) => h("i", { class: `d${n} ${i === st.recent.length - 1 ? "today" : ""}`, title: `${n} of 3` }))),
        h("div", { class: "row", style: { marginTop: "12px" } },
          h("button", { class: "btn wide", id: "btn-garden", onclick: () => go(gardenScreen()) }, h("span", { html: ic.garden }), ` Garden · ${st.level}`),
          h("button", { class: "btn wide", id: "btn-colours", onclick: () => go(coloursScreen()) }, h("span", { html: ic.palette }), " Colours"),
        ),
        h("p", { class: "home-stats" }, `${st.stars} stars · best streak ${st.bestStreak} · ${st.drawn.toLocaleString()} lines drawn`),
      );
      // a finished rangoli to look at (a garden design, never today's answer)
      show = new Board(root.querySelector<HTMLCanvasElement>("#show")!, null);
      show.palette = colours(st);
      // a different finished design each day
      const p = await core<Puzzle>("showcase", { k: Number(today().replace(/-/g, "")) % 97 }).catch(() => null);
      if (p) {
        show.load(p);
        drawAll(show);
        show.bloom();
      }
    },
    leave() {
      show?.dispose();
    },
  };
}

/** Draws a whole puzzle into a board (for the showcase): follows the core's hints. */
function drawAll(b: Board): void {
  const p = b.puzzle!;
  // a simple Hierholzer walk, on the screen side, for display only
  const adj: Array<Array<[number, number]>> = p.dots.map(() => []);
  p.lines.forEach(([a, c], i) => (adj[a].push([c, i]), adj[c].push([a, i])));
  const used = p.lines.map(() => false);
  const stack = [p.lines[0][0]];
  const circuit: number[] = [];
  while (stack.length) {
    const v = stack[stack.length - 1];
    const nx = adj[v].find(([, e]) => !used[e]);
    if (nx) {
      used[nx[1]] = true;
      stack.push(nx[0]);
    } else circuit.push(stack.pop()!);
  }
  b.load(p, circuit.reverse());
}

function settings(): Screen {
  return settingsScreen({
    about: "Daily Rangoli. Trace each rangoli in one unbroken line, three new ones every day, and watch it bloom. Made by AIPATH DIGINEXT.",
    privacy: PRIVACY,
    onReset: async () => void (await core("reset", { today: today() })),
    back: () => go(titleScreen()),
    backIcon: icon.back,
  });
}

// ---- garden -------------------------------------------------------------------------------

function gardenScreen(): Screen {
  let root: HTMLElement;
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    async mounted() {
      const st = await state();
      const grid = h("div", { class: "levels" });
      for (let n = st.level; n >= 1; n--) {
        const s = st.garden[n - 1] ?? 0;
        grid.append(h("button", { class: `lvl ${n === st.level ? "now" : ""}`, id: n === st.level ? "garden-now" : undefined, onclick: () => go(puzzleScreen({ n })) }, h("b", {}, String(n)), n === st.level ? h("span", { class: "st" }, "New") : starRow(s)));
      }
      root.append(backRow("Garden", () => go(titleScreen())), h("p", { class: "muted", style: { margin: "-6px 0 12px" } }, "Endless rangolis that grow as you go. Stars here count toward new colours."), grid);
    },
    back: () => (go(titleScreen()), true),
  };
}

// ---- colours ------------------------------------------------------------------------------

function coloursScreen(): Screen {
  let root: HTMLElement;
  const draw = async () => {
    const st = await state();
    root.replaceChildren(
      backRow("Colours", () => go(titleScreen())),
      h("p", { class: "muted", style: { margin: "-6px 0 12px" } }, `The powders your rangolis bloom in. You have ${st.stars} stars and a best streak of ${st.bestStreak}.`),
      ...st.palettes.map((p) =>
        h("button", {
          class: `pal ${p.id === st.palette ? "chosen" : ""} ${p.unlocked ? "" : "locked"}`,
          id: `pal-${p.id}`,
          onclick: async () => {
            if (!p.unlocked) return toast(`Opens at ${p.need}`);
            await core("palette", { id: p.id, today: today() });
            sfx.tap();
            void draw();
          },
        },
          h("span", { class: "sw" }, p.colors.map((c) => h("i", { style: { background: c } }))),
          h("b", { class: "grow" }, p.name),
          p.id === st.palette ? h("span", { html: icon.check }) : p.unlocked ? null : h("small", {}, h("span", { html: icon.lock }), ` ${p.need}`),
        ),
      ),
    );
  };
  return {
    banner: true,
    render() {
      root = h("div", { class: "screen" });
      return root;
    },
    mounted: () => void draw(),
    back: () => (go(titleScreen()), true),
  };
}

// ---- a puzzle -----------------------------------------------------------------------------

export type Which = { date: string; tier: number } | { n: number };

export function puzzleScreen(which: Which): Screen {
  let board: Board | null = null;
  let root: HTMLElement;
  let started = 0;
  let timer = 0;
  let hintsUsed = 0;
  let hints = 0;
  let finished = false;
  const daily = "date" in which;
  const title = daily ? `${TIERS[which.tier].name}` : `Garden ${which.n}`;

  const progress = () => {
    if (!board) return;
    root.querySelector("#prog")!.textContent = `${board.drawn} / ${board.total}`;
    root.querySelector<HTMLElement>("#prog-bar")!.style.width = `${(board.drawn / Math.max(1, board.total)) * 100}%`;
    const hb = root.querySelector<HTMLElement>("#btn-hint")!;
    hb.querySelector(".n")!.textContent = hints > 0 ? String(hints) : "";
    hb.classList.toggle("video", hints === 0);
  };

  async function hint(): Promise<void> {
    if (!board || finished) return;
    if (hints === 0) {
      if (!rewardedReady()) return toast("No hints left today. More tomorrow!");
      if (!(await showRewarded())) return toast("The video didn't finish, so no hint this time");
      hints = (await core<{ hints: number }>("grant_hint", { today: today() })).hints;
    }
    try {
      let r = await core<any>("hint", { ...which, path: board.path, today: today() });
      if (r.undo) {
        board.undo(r.undo);
        toast(r.undo === 1 ? "That last line led nowhere: taken back" : `Those ${r.undo} lines led nowhere: taken back`);
        r = await core<any>("hint", { ...which, path: board.path, today: today() });
      }
      hints = r.hints;
      if (r.next) {
        hintsUsed += 1;
        board.showHint(r.next[0], r.next[1]);
        if (!board.path.length) toast("Start at the glowing line");
        sfx.soft();
      }
    } catch (e) {
      toast(String((e as Error).message || e));
    }
    progress();
  }

  async function done(): Promise<void> {
    if (!board || finished) return;
    finished = true;
    clearInterval(timer);
    const secs = Math.round((performance.now() - started) / 1000);
    sfx.great();
    vibrate(40);
    const r: any = await core("finish", { ...which, path: board.path, hints: hintsUsed, secs, today: today() });
    await wait(2600);
    await afterRound();
    if (r.stars === 3) noteGoodMoment(1);
    const stars = h("div", { class: "stars" }, [0, 1, 2].map((i) => h("span", { class: `s ${i < r.stars ? "on" : ""}`, style: { animationDelay: `${0.15 + i * 0.18}s` }, html: ic.star })));
    const left = daily ? r.state.today.stars.findIndex((s: number) => s === 0) : -1;
    const next = daily
      ? left >= 0
        ? h("button", { class: "btn primary wide", id: "btn-next", onclick: () => go(puzzleScreen({ date: which.date, tier: left })) }, `Next · ${TIERS[left].name}`)
        : h("button", { class: "btn primary wide", id: "btn-next", onclick: () => go(puzzleScreen({ n: r.state.level })) }, `Garden · ${r.state.level}`)
      : h("button", { class: "btn primary wide", id: "btn-next", onclick: () => go(puzzleScreen({ n: which.n + 1 })) }, `Next · Garden ${which.n + 1}`);
    const notes: HTMLElement[] = [];
    if (daily && r.streakUp) notes.push(h("p", { class: "streak-line" }, h("span", { html: ic.fire }), ` ${r.streak} day${r.streak === 1 ? "" : "s"} in a row`));
    if (daily && r.bloom) notes.push(h("p", { class: "bloom-line" }, "All three done today. Full bloom!"));
    for (const u of r.unlocked) notes.push(h("p", { class: "unlock-line" }, `New colours: ${u.name}`));
    root.append(
      h("div", { class: "result on" },
        h("div", { class: "result-card" },
          stars,
          h("h2", {}, r.stars === 3 ? "Beautiful!" : r.stars === 2 ? "Lovely work" : "Finished!"),
          h("p", {}, `${r.lines} lines in ${fmt(secs)}${hintsUsed ? ` · ${hintsUsed} hint${hintsUsed === 1 ? "" : "s"}` : ""}`),
          ...notes,
          h("div", { class: "col", style: { marginTop: "12px" } },
            next,
            h("div", { class: "row" },
              h("button", { class: "btn wide", id: "btn-look", onclick: (e: Event) => ((e.target as HTMLElement).closest(".result")!.classList.toggle("peek")) }, "Look again"),
              h("button", { class: "btn wide ghost", onclick: () => go(titleScreen()) }, "Today"),
            ),
          ),
        ),
      ),
    );
    sfx.coin();
    askIfDue(5);
  }

  return {
    banner: false,
    render() {
      root = h("div", { class: "screen play" },
        h("div", { class: "play-top" },
          h("button", { class: "icon-btn glass", "aria-label": "Back", html: icon.back, onclick: () => go(daily ? titleScreen() : gardenScreen()) }),
          h("div", { class: "grow" }, h("b", { class: "ptitle" }, title), h("div", { class: "pbar" }, h("i", { id: "prog-bar" }))),
          h("div", { class: "pinfo" }, h("span", { id: "prog" }, ""), h("span", { id: "clock" }, "0:00")),
        ),
        h("div", { class: "board-wrap" }, h("canvas", { id: "board" })),
        h("div", { class: "tip", id: "tip" }, "Trace every line in one go. Start on any dot."),
        h("div", { class: "controls" },
          h("button", { class: "btn ctl", id: "btn-undo", onclick: () => board?.undo(1) }, h("span", { html: icon.undo }), " Undo"),
          h("button", { class: "btn ctl", id: "btn-restart", onclick: () => board?.restart() }, h("span", { html: ic.restart }), " Again"),
          h("button", { class: "btn ctl hint", id: "btn-hint", onclick: () => void hint() }, h("span", { html: ic.bulb }), " Hint", h("span", { class: "n" }, "")),
        ),
      );
      return root;
    },
    async mounted() {
      let p: Puzzle;
      let st: State;
      try {
        [p, st] = await Promise.all([core<Puzzle>("puzzle", which as Record<string, unknown>), state()]);
      } catch (e) {
        toast(String((e as Error).message || e));
        return go(titleScreen());
      }
      hints = st.hints;
      board = new Board(root.querySelector<HTMLCanvasElement>("#board")!, {
        drew(n) {
          if (!started) {
            started = performance.now();
            timer = window.setInterval(() => (root.querySelector("#clock")!.textContent = fmt((performance.now() - started) / 1000)), 500);
            root.querySelector("#tip")!.textContent = "Drag back along the line to take it back.";
          }
          if (n > 0) sfx.tick();
          progress();
        },
        undid() {
          sfx.soft();
          progress();
        },
        stuck() {
          sfx.bad();
          vibrate(60);
          toast("Stuck! Drag back or tap Undo");
        },
        done() {
          progress();
          void done();
        },
      });
      board.palette = colours(st);
      board.load(p);
      (window as any).__p = { board, hint, puzzle: p };
      progress();
    },
    leave() {
      clearInterval(timer);
      board?.dispose();
      board = null;
      (window as any).__p = null;
    },
    back: () => (go(daily ? titleScreen() : gardenScreen()), true),
  };
}
