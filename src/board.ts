// The rangoli board: chalk dots on a red-oxide floor, the pattern's lines as faint guides, and
// the player's single line drawn over them by dragging from dot to dot. Dragging back over the
// last line takes it back. When every line is drawn the pattern blooms: each closed shape it
// makes fills with coloured powder, ring by ring from the middle.

export type Dot = [number, number];
export interface Puzzle {
  key: string;
  title: string;
  size: number;
  dots: Dot[];
  lines: [number, number][];
}

export interface BoardEvents {
  drew(count: number): void;
  undid(count: number): void;
  stuck(): void;
  done(): void;
}

const FLOOR = "#8E2F23";

/** A mottled red-oxide floor, painted once. */
function floorTexture(size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.75);
  g.addColorStop(0, "#A33A2B");
  g.addColorStop(1, "#7A2519");
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const img = x.getImageData(0, 0, size, size);
  let s = 1234567;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const n = ((s >> 8) % 23) - 11;
    img.data[i] += n;
    img.data[i + 1] += n * 0.6;
    img.data[i + 2] += n * 0.5;
  }
  x.putImageData(img, 0, 0);
  return c;
}

export class Board {
  puzzle: Puzzle | null = null;
  path: number[] = [];
  /** Which line each step of the path used. */
  private order: number[] = [];
  private used: boolean[] = [];
  private adj: Array<Array<[number, number]>> = [];
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private spacing = 40;
  private cx = 0;
  private cy = 0;
  private floor: HTMLCanvasElement | null = null;
  private ro: ResizeObserver;
  private raf = 0;
  private t0 = performance.now();
  private anim = new Map<number, number>(); // line -> time drawn
  private hintLine: [number, number] | null = null;
  private hintAt = 0;
  private bloomAt = 0;
  private bloomLayer: HTMLCanvasElement | null = null;
  private petals: Array<{ x: number; y: number; vx: number; vy: number; r: number; a: number; c: string }> = [];
  private down = false;
  private shake = 0;
  palette = ["#F59E0B", "#EA580C", "#FDE047", "#DC2626", "#16A34A"];
  /** Display only (the title): no input. */
  readonly display: boolean;
  bloomed = false;

  constructor(private canvas: HTMLCanvasElement, private ev: BoardEvents | null) {
    this.display = !ev;
    this.ctx = canvas.getContext("2d")!;
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(canvas);
    this.fit();
    if (ev) {
      canvas.addEventListener("pointerdown", this.onDown);
      canvas.addEventListener("pointermove", this.onMove);
      window.addEventListener("pointerup", this.onUp);
      window.addEventListener("pointercancel", this.onUp);
    }
    const frame = () => {
      this.draw();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private fit(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.layout();
  }

  private layout(): void {
    const n = this.puzzle?.size ?? 3;
    const side = Math.min(this.w, this.h);
    this.spacing = (side * 0.86) / (2 * n);
    this.cx = this.w / 2;
    this.cy = this.h / 2;
    this.floor = floorTexture(Math.round(Math.max(this.w, this.h) * this.dpr * 0.5) || 64);
    if (this.bloomed && this.puzzle) this.bloomLayer = this.makeBloom();
  }

  load(p: Puzzle, path: number[] = []): void {
    this.puzzle = p;
    this.adj = p.dots.map(() => []);
    p.lines.forEach(([a, b], i) => {
      this.adj[a].push([b, i]);
      this.adj[b].push([a, i]);
    });
    this.reset();
    this.layout();
    for (let i = 1; i < path.length; i++) this.step(path[i - 1], path[i], true);
    if (path.length) this.path = [...path];
  }

  reset(): void {
    this.path = [];
    this.order = [];
    this.used = this.puzzle ? this.puzzle.lines.map(() => false) : [];
    this.anim.clear();
    this.hintLine = null;
    this.bloomed = false;
    this.bloomLayer = null;
    this.petals = [];
  }

  get drawn(): number {
    return this.order.length;
  }

  get total(): number {
    return this.puzzle?.lines.length ?? 0;
  }

  /** Screen position of a dot (CSS px). */
  at(i: number): { x: number; y: number } {
    const [x, y] = this.puzzle!.dots[i];
    return { x: this.cx + x * this.spacing, y: this.cy - y * this.spacing };
  }

  private nearest(px: number, py: number): number | null {
    if (!this.puzzle) return null;
    let best: number | null = null;
    let bd = this.spacing * 0.42;
    this.puzzle.dots.forEach((_, i) => {
      if (!this.adj[i].length) return;
      const p = this.at(i);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bd) (bd = d), (best = i);
    });
    return best;
  }

  private step(u: number, v: number, quiet = false): boolean {
    const e = this.adj[u].find(([x, e]) => x === v && !this.used[e]);
    if (!e) return false;
    this.used[e[1]] = true;
    this.order.push(e[1]);
    this.path.push(v);
    this.anim.set(e[1], quiet ? 0 : performance.now());
    return true;
  }

  /** Extends the line to dot `v` if there's an undrawn line to it. Public for tests. */
  tryTo(v: number): boolean {
    if (this.bloomed) return false;
    if (!this.path.length) {
      if (!this.adj[v]?.length) return false;
      this.path = [v];
      this.hintLine = null;
      this.ev?.drew(0);
      return true;
    }
    const u = this.path[this.path.length - 1];
    if (u === v) return false;
    // dragging back over the last line takes it back
    if (this.path.length >= 2 && this.path[this.path.length - 2] === v) {
      this.undo(1);
      return true;
    }
    if (!this.step(u, v)) return false;
    this.hintLine = null;
    this.ev?.drew(this.order.length);
    if (this.order.length === this.total) {
      this.bloom();
      this.ev?.done();
    } else if (!this.adj[v].some(([, e]) => !this.used[e])) {
      this.shake = performance.now();
      this.ev?.stuck();
    }
    return true;
  }

  undo(k = 1): void {
    if (this.bloomed) return;
    for (let i = 0; i < k && this.order.length; i++) {
      const e = this.order.pop()!;
      this.used[e] = false;
      this.anim.delete(e);
      this.path.pop();
    }
    if (!this.order.length && k > 0 && this.path.length === 1 && this.down === false) {
      // keep the start dot
    }
    this.hintLine = null;
    this.ev?.undid(this.order.length);
  }

  restart(): void {
    if (this.bloomed) return;
    this.reset();
    this.ev?.undid(0);
  }

  showHint(a: number, b: number): void {
    this.hintLine = [a, b];
    this.hintAt = performance.now();
  }

  private onDown = (e: PointerEvent) => {
    if (!this.puzzle || this.bloomed) return;
    this.down = true;
    this.canvas.setPointerCapture?.(e.pointerId);
    const r = this.canvas.getBoundingClientRect();
    const v = this.nearest(e.clientX - r.left, e.clientY - r.top);
    if (v === null) return;
    if (!this.path.length || this.path.length === 1 && !this.order.length) {
      // pick (or re-pick) where to start
      this.path = [];
      this.tryTo(v);
      return;
    }
    if (v !== this.path[this.path.length - 1]) this.tryTo(v);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.down || !this.puzzle || this.bloomed || !this.path.length) return;
    const r = this.canvas.getBoundingClientRect();
    const v = this.nearest(e.clientX - r.left, e.clientY - r.top);
    if (v !== null && v !== this.path[this.path.length - 1]) this.tryTo(v);
  };

  private onUp = () => {
    this.down = false;
  };

  // ---- bloom -------------------------------------------------------------------------------

  bloom(): void {
    this.bloomed = true;
    this.bloomAt = performance.now();
    this.bloomLayer = this.makeBloom();
    // marigold petals drifting over the board
    const cols = ["#F59E0B", "#FB923C", "#FDE047", "#F43F5E", "#FFFFFF"];
    for (let i = 0; i < 46; i++)
      this.petals.push({ x: Math.random() * this.w, y: -Math.random() * this.h * 0.8, vx: (Math.random() - 0.5) * 30, vy: 40 + Math.random() * 60, r: 3 + Math.random() * 4, a: Math.random() * 6, c: cols[i % cols.length] });
  }

  /** Finds every closed shape the drawing makes (flood fill between the lines) and paints it. */
  private makeBloom(): HTMLCanvasElement {
    const p = this.puzzle!;
    const S = Math.round(Math.min(this.w, this.h) * this.dpr);
    const sp = this.spacing * this.dpr;
    const ox = (this.cx - (this.w - Math.min(this.w, this.h)) / 2) * this.dpr;
    const oy = (this.cy - (this.h - Math.min(this.w, this.h)) / 2) * this.dpr;
    const wall = document.createElement("canvas");
    wall.width = wall.height = S;
    const wx = wall.getContext("2d")!;
    wx.fillStyle = "#fff";
    wx.fillRect(0, 0, S, S);
    wx.strokeStyle = "#000";
    wx.lineCap = "round";
    wx.lineWidth = Math.max(2, sp * 0.06);
    const P = (i: number) => [ox + p.dots[i][0] * sp, oy - p.dots[i][1] * sp];
    wx.beginPath();
    for (const [a, b] of p.lines) {
      const [x1, y1] = P(a);
      const [x2, y2] = P(b);
      wx.moveTo(x1, y1);
      wx.lineTo(x2, y2);
    }
    wx.stroke();
    const img = wx.getImageData(0, 0, S, S);
    const d = img.data;
    const region = new Int32Array(S * S).fill(-1);
    const out = document.createElement("canvas");
    out.width = out.height = S;
    const ox2 = out.getContext("2d")!;
    const outImg = ox2.createImageData(S, S);
    const od = outImg.data;
    const n = p.size;
    let id = 0;
    const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const pal = this.palette.map(hex);
    // seeds: the middle of every quarter of every lattice cell
    for (let gy = -n; gy < n; gy++)
      for (let gx = -n; gx < n; gx++)
        for (const [fx, fy] of [[0.5, 0.2], [0.8, 0.5], [0.5, 0.8], [0.2, 0.5]]) {
          const sx = Math.round(ox + (gx + fx) * sp);
          const sy = Math.round(oy - (gy + fy) * sp);
          if (sx < 0 || sy < 0 || sx >= S || sy >= S) continue;
          const k0 = sy * S + sx;
          if (region[k0] !== -1 || d[k0 * 4] < 128) continue;
          // scanline flood fill
          const pix: number[] = [];
          let edge = false;
          const stack = [k0];
          region[k0] = id;
          while (stack.length) {
            const k = stack.pop()!;
            pix.push(k);
            const x = k % S;
            const y = (k - x) / S;
            if (x === 0 || y === 0 || x === S - 1 || y === S - 1) edge = true;
            for (const nk of [k - 1, k + 1, k - S, k + S]) {
              if (nk < 0 || nk >= S * S || region[nk] !== -1 || d[nk * 4] < 128) continue;
              if ((nk === k - 1 && x === 0) || (nk === k + 1 && x === S - 1)) continue;
              region[nk] = id;
              stack.push(nk);
            }
          }
          if (!edge && pix.length) {
            // colour by distance of the shape's middle from the centre (keeps the symmetry)
            let mx = 0;
            let my = 0;
            for (const k of pix) (mx += k % S), (my += Math.floor(k / S));
            mx /= pix.length;
            my /= pix.length;
            const ring = Math.round((Math.hypot(mx - ox, my - oy) / sp) * 2);
            const [r, g, b] = pal[ring % pal.length];
            let s = (ring + 7) * 2654435761;
            for (const k of pix) {
              s = (s * 1103515245 + 12345) & 0x7fffffff;
              const j = ((s >> 9) % 31) - 15; // powder grain
              od[k * 4] = r + j;
              od[k * 4 + 1] = g + j;
              od[k * 4 + 2] = b + j;
              od[k * 4 + 3] = 255;
            }
          }
          id++;
        }
    ox2.putImageData(outImg, 0, 0);
    return out;
  }

  // ---- drawing -----------------------------------------------------------------------------

  private draw(): void {
    const c = this.ctx;
    const now = performance.now();
    const t = (now - this.t0) / 1000;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.floor) c.drawImage(this.floor, 0, 0, this.w, this.h);
    else {
      c.fillStyle = FLOOR;
      c.fillRect(0, 0, this.w, this.h);
    }
    const p = this.puzzle;
    if (!p) return;
    const sh = this.shake && now - this.shake < 400 ? Math.sin((now - this.shake) / 25) * 4 * (1 - (now - this.shake) / 400) : 0;
    c.save();
    c.translate(sh, 0);
    const sp = this.spacing;
    // bloom fills, revealed ring by ring
    if (this.bloomLayer) {
      const k = this.display ? 1 : Math.min(1, (now - this.bloomAt) / 1400);
      const side = Math.min(this.w, this.h);
      c.save();
      c.beginPath();
      c.arc(this.cx, this.cy, k * side * 0.75, 0, Math.PI * 2);
      c.clip();
      c.drawImage(this.bloomLayer, (this.w - side) / 2, (this.h - side) / 2, side, side);
      c.restore();
    }
    // all dots of the diamond, faint, and the pattern's dots brighter
    p.dots.forEach((_, i) => {
      const q = this.at(i);
      const on = this.adj[i].length > 0;
      c.fillStyle = on ? "rgba(255,248,235,0.95)" : "rgba(255,240,220,0.25)";
      c.beginPath();
      c.arc(q.x, q.y, on ? sp * 0.075 : sp * 0.045, 0, Math.PI * 2);
      c.fill();
    });
    // guide lines: what's still to draw
    if (!this.bloomed) {
      c.lineCap = "round";
      c.lineWidth = Math.max(1.5, sp * 0.035);
      c.strokeStyle = "rgba(255,240,220,0.32)";
      c.setLineDash([sp * 0.07, sp * 0.11]);
      c.beginPath();
      p.lines.forEach(([a, b], i) => {
        if (this.used[i]) return;
        const A = this.at(a);
        const B = this.at(b);
        c.moveTo(A.x, A.y);
        c.lineTo(B.x, B.y);
      });
      c.stroke();
      c.setLineDash([]);
    }
    // the drawn line: chalk white with a soft glow; new segments grow in
    c.lineCap = "round";
    c.lineJoin = "round";
    const chalk = (width: number, style: string) => {
      c.lineWidth = width;
      c.strokeStyle = style;
      c.beginPath();
      for (let s = 0; s < this.order.length; s++) {
        const A = this.at(this.path[s]);
        const B = this.at(this.path[s + 1]);
        const born = this.anim.get(this.order[s]) ?? 0;
        const f = born ? Math.min(1, (now - born) / 120) : 1;
        c.moveTo(A.x, A.y);
        c.lineTo(A.x + (B.x - A.x) * f, A.y + (B.y - A.y) * f);
      }
      c.stroke();
    };
    if (this.bloomed) {
      chalk(sp * 0.16, "rgba(255,250,240,0.25)");
      chalk(sp * 0.085, "#FFF8EC");
    } else {
      chalk(sp * 0.22, "rgba(255,240,200,0.14)");
      chalk(sp * 0.1, "#FFF8EC");
    }
    // the hint: a gold line that pulses
    if (this.hintLine && !this.bloomed) {
      const A = this.at(this.hintLine[0]);
      const B = this.at(this.hintLine[1]);
      const a = 0.55 + 0.45 * Math.sin((now - this.hintAt) / 160);
      c.strokeStyle = `rgba(253,224,71,${a})`;
      c.lineWidth = sp * 0.13;
      c.beginPath();
      c.moveTo(A.x, A.y);
      c.lineTo(B.x, B.y);
      c.stroke();
    }
    // where the line is now (and where it started)
    if (this.path.length && !this.bloomed) {
      const s = this.at(this.path[0]);
      c.strokeStyle = "rgba(255,248,235,0.7)";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(s.x, s.y, sp * 0.2, 0, Math.PI * 2);
      c.stroke();
      const q = this.at(this.path[this.path.length - 1]);
      const pulse = 0.22 + 0.05 * Math.sin(t * 6);
      c.fillStyle = "#FDE047";
      c.beginPath();
      c.arc(q.x, q.y, sp * 0.12, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(253,224,71,0.8)";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(q.x, q.y, sp * pulse, 0, Math.PI * 2);
      c.stroke();
    }
    // flowers on the dots once it blooms
    if (this.bloomed) {
      const k = this.display ? 1 : Math.min(1, Math.max(0, (now - this.bloomAt - 600) / 900));
      p.dots.forEach((_, i) => {
        if (!this.adj[i].length) return;
        const q = this.at(i);
        const r = sp * 0.11 * k;
        if (r <= 0.2) return;
        c.fillStyle = "#FFF8EC";
        for (let j = 0; j < 5; j++) {
          const a = (j / 5) * Math.PI * 2 + t * 0.3;
          c.beginPath();
          c.arc(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r, r * 0.62, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = "#F59E0B";
        c.beginPath();
        c.arc(q.x, q.y, r * 0.6, 0, Math.PI * 2);
        c.fill();
      });
    }
    c.restore();
    // petals
    if (this.petals.length) {
      const dt = 1 / 60;
      for (const pt of this.petals) {
        pt.x += pt.vx * dt + Math.sin(t * 2 + pt.a) * 0.6;
        pt.y += pt.vy * dt;
        pt.a += dt * 2;
        c.save();
        c.translate(pt.x, pt.y);
        c.rotate(pt.a);
        c.fillStyle = pt.c;
        c.beginPath();
        c.ellipse(0, 0, pt.r, pt.r * 0.55, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      this.petals = this.petals.filter((pt) => pt.y < this.h + 20);
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
  }
}
