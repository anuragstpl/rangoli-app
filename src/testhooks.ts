// Hooks for the emulator smoke test and store screenshots.
import { core } from "./kit/core";
import { go, wait } from "./kit/ui";
import { puzzleScreen, titleScreen, today } from "./screens";

type W = Window & Record<string, any>;
async function until(f: () => boolean, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (f()) return true;
    await wait(100);
  }
  return false;
}
const text = () => (document.querySelector("#app .screen") as HTMLElement | null)?.innerText.slice(0, 400) ?? "";

/** An Euler circuit of the puzzle's lines (Hierholzer), as dot indices. */
function solution(p: { dots: unknown[]; lines: [number, number][] }): number[] {
  const adj: Array<Array<[number, number]>> = p.dots.map(() => []);
  p.lines.forEach(([a, b], i) => (adj[a].push([b, i]), adj[b].push([a, i])));
  const used = p.lines.map(() => false);
  const stack = [p.lines[0][0]];
  const out: number[] = [];
  while (stack.length) {
    const v = stack[stack.length - 1];
    const nx = adj[v].find(([, e]) => !used[e]);
    if (nx) {
      used[nx[1]] = true;
      stack.push(nx[0]);
    } else out.push(stack.pop()!);
  }
  return out.reverse();
}

export function installTestHooks(): void {
  const w = window as W;
  w.__g = {
    core,
    text,
    today,
    go: { title: () => go(titleScreen()) },
    /** Opens a puzzle (tier 0-2 today, or garden n with n >= 10 as {n}) and draws `frac` of it, dot by dot. */
    async play(which: { tier?: number; n?: number } = { tier: 0 }, frac = 1, delay = 60) {
      go(puzzleScreen(which.n ? { n: which.n } : { date: today(), tier: which.tier ?? 0 }));
      if (!(await until(() => !!w.__p?.board?.puzzle))) return "no puzzle";
      const b = w.__p.board;
      const path = solution(b.puzzle);
      const upto = Math.max(1, Math.round((path.length - 1) * frac) + 1);
      for (let i = 0; i < upto; i++) {
        b.tryTo(path[i]);
        await wait(delay);
      }
      if (frac >= 1 && !(await until(() => !!document.querySelector("#btn-next"), 15000))) return "no result: " + text();
      return JSON.stringify({ drawn: b.drawn, total: b.total });
    },
  };
}
