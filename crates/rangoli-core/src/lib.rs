//! Daily Rangoli core: the puzzles, the checking, hints, stars, streaks, palettes and the
//! player's progress.
//!
//! A puzzle is a rangoli on a diamond of dots, symmetric under the eight turns and flips of a
//! square. It is built as the sum (mod 2) of small closed shapes and their mirror images, so
//! every dot has an even number of lines: the whole pattern can always be traced in one
//! unbroken line that ends where it began, like a kolam. Puzzles are made from the date (three a
//! day) or from the garden level number, so everyone gets the same ones.

mod rng;

use rng::{seed_of, Rng};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};

pub type P = (i32, i32);

/// The eight symmetries of the square.
fn sym(p: P, g: usize) -> P {
    let (x, y) = p;
    match g {
        0 => (x, y),
        1 => (-y, x),
        2 => (-x, -y),
        3 => (y, -x),
        4 => (-x, y),
        5 => (x, -y),
        6 => (y, x),
        _ => (-y, -x),
    }
}

fn norm(a: P, b: P) -> (P, P) {
    if a <= b { (a, b) } else { (b, a) }
}

fn inside(p: P, r: i32) -> bool {
    p.0.abs() + p.1.abs() <= r
}

/// Small closed shapes the patterns are made of (relative to an anchor dot).
const SHAPES: [&[P]; 9] = [
    &[(0, 0), (1, 0), (1, 1), (0, 1)],                  // square
    &[(0, 0), (1, 0), (1, 1)],                          // half square
    &[(1, 0), (0, 1), (-1, 0), (0, -1)],                // diamond round a dot
    &[(0, 0), (1, 1), (2, 0), (1, -1)],                 // diamond beside a dot
    &[(0, 0), (2, 0), (2, 1), (0, 1)],                  // long box (orthogonal steps of 1 below)
    &[(0, 0), (1, 1), (0, 2), (-1, 1)],                 // tall diamond
    &[(0, 0), (1, 0), (2, 1), (1, 1)],                  // leaning parallelogram
    &[(0, 0), (1, 1), (1, 0)],                          // half square, other way
    &[(0, 0), (1, 0), (2, 0), (2, 1), (1, 2), (0, 1)],  // petal
];

/// The lattice steps along a shape's side (sides longer than one step go through the dots).
fn side_steps(a: P, b: P) -> Vec<(P, P)> {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let n = dx.abs().max(dy.abs());
    if n == 0 || (dx != 0 && dy != 0 && dx.abs() != dy.abs()) {
        return vec![];
    }
    let (sx, sy) = (dx / n, dy / n);
    (0..n).map(|i| norm((a.0 + sx * i, a.1 + sy * i), (a.0 + sx * (i + 1), a.1 + sy * (i + 1)))).collect()
}

#[derive(Serialize, Clone, Debug)]
pub struct Puzzle {
    /// "d:YYYY-MM-DD:tier" or "g:n"
    pub key: String,
    pub title: String,
    pub size: i32,
    /// Dot positions (x, y), centre at 0,0.
    pub dots: Vec<P>,
    /// Lines as pairs of dot indices.
    pub lines: Vec<(usize, usize)>,
}

impl Puzzle {
    /// Builds a pattern of `size` (dots with |x|+|y| <= size) with a line count in [lo, hi].
    pub fn make(key: String, title: String, seed: u64, size: i32, shapes: (i64, i64), lo: usize, hi: usize) -> Puzzle {
        let mut best: Option<BTreeSet<(P, P)>> = None;
        for attempt in 0..400u64 {
            let mut r = Rng::new(seed ^ attempt.wrapping_mul(0x9E37_79B9_7F4A_7C15));
            let mut set: BTreeSet<(P, P)> = BTreeSet::new();
            let k = r.range(shapes.0, shapes.1);
            for _ in 0..k {
                let shape = *r.pick(&SHAPES);
                let anchor = (r.range(-size as i64, size as i64) as i32, r.range(-size as i64, size as i64) as i32);
                let pts: Vec<P> = shape.iter().map(|&(x, y)| (anchor.0 + x, anchor.1 + y)).collect();
                if !pts.iter().all(|&p| inside(p, size)) {
                    continue;
                }
                let mut edges: Vec<(P, P)> = Vec::new();
                for i in 0..pts.len() {
                    edges.extend(side_steps(pts[i], pts[(i + 1) % pts.len()]));
                }
                if edges.is_empty() {
                    continue;
                }
                // the distinct mirror images of the shape, each added once (mod 2)
                let mut images: BTreeSet<Vec<(P, P)>> = BTreeSet::new();
                for g in 0..8 {
                    let mut im: Vec<(P, P)> = edges.iter().map(|&(a, b)| norm(sym(a, g), sym(b, g))).collect();
                    im.sort();
                    images.insert(im);
                }
                for im in images {
                    // a shape whose own sides overlap (it can't happen with these, but be safe)
                    let mut once: HashMap<(P, P), u32> = HashMap::new();
                    for e in im {
                        *once.entry(e).or_default() += 1;
                    }
                    for (e, c) in once {
                        if c % 2 == 1 && !set.remove(&e) {
                            set.insert(e);
                        }
                    }
                }
            }
            if set.len() < lo || set.len() > hi || !connected(&set) {
                continue;
            }
            best = Some(set);
            break;
        }
        // fall back to a plain ring of diamonds (always valid) if nothing fitted
        let set = best.unwrap_or_else(|| {
            let mut s = BTreeSet::new();
            for &(a, b) in &[((1, 0), (0, 1)), ((0, 1), (-1, 0)), ((-1, 0), (0, -1)), ((0, -1), (1, 0))] {
                s.insert(norm(a, b));
            }
            s
        });
        let mut dots: Vec<P> = Vec::new();
        for y in -size..=size {
            for x in -size..=size {
                if inside((x, y), size) {
                    dots.push((x, y));
                }
            }
        }
        let index: HashMap<P, usize> = dots.iter().enumerate().map(|(i, &p)| (p, i)).collect();
        let lines = set.iter().map(|&(a, b)| (index[&a], index[&b])).collect();
        Puzzle { key, title, size, dots, lines }
    }

    pub fn daily(date: &str, tier: u32) -> Puzzle {
        let seed = seed_of(&format!("rangoli-{date}-{tier}"));
        let (size, shapes, lo, hi, name) = match tier {
            0 => (2, (2, 3), 12, 22, "Morning"),
            1 => (3, (3, 5), 22, 38, "Noon"),
            _ => (4, (4, 7), 36, 60, "Evening"),
        };
        Puzzle::make(format!("d:{date}:{tier}"), name.into(), seed, size, shapes, lo, hi)
    }

    pub fn level(n: u32) -> Puzzle {
        let seed = 0xA11_0000 + n as u64 * 104_729;
        let (size, shapes, lo, hi) = match n {
            0..=3 => (2, (1, 2), 8, 16),
            4..=8 => (2, (2, 3), 12, 22),
            9..=16 => (3, (2, 4), 18, 30),
            17..=28 => (3, (3, 5), 24, 40),
            29..=45 => (4, (4, 6), 32, 52),
            _ => (4, (5, 8), 40, 64),
        };
        Puzzle::make(format!("g:{n}"), format!("Garden {n}"), seed, size, shapes, lo, hi)
    }

    fn adj(&self) -> Vec<Vec<(usize, usize)>> {
        let mut a = vec![Vec::new(); self.dots.len()];
        for (i, &(u, v)) in self.lines.iter().enumerate() {
            a[u].push((v, i));
            a[v].push((u, i));
        }
        a
    }

    /// Follows a drawn path (dot indices). Returns the lines used, in order, or why it's wrong.
    pub fn walk(&self, path: &[usize]) -> Result<Vec<usize>, String> {
        let adj = self.adj();
        let mut used = vec![false; self.lines.len()];
        let mut order = Vec::new();
        for w in path.windows(2) {
            let (u, v) = (w[0], w[1]);
            if u >= self.dots.len() || v >= self.dots.len() {
                return Err("That dot isn't on the board".into());
            }
            let e = adj[u].iter().find(|&&(x, e)| x == v && !used[e]).map(|&(_, e)| e).ok_or("There's no line left between those dots")?;
            used[e] = true;
            order.push(e);
        }
        Ok(order)
    }

    /// Can the rest be finished from `at`, with `used` lines already drawn?
    fn finishable(&self, adj: &[Vec<(usize, usize)>], used: &[bool], at: usize) -> bool {
        let left: usize = used.iter().filter(|&&u| !u).count();
        if left == 0 {
            return true;
        }
        // every remaining line must be reachable from `at` through remaining lines
        let mut seen = vec![false; self.dots.len()];
        let mut q = VecDeque::from([at]);
        seen[at] = true;
        let mut reached = 0usize;
        let mut counted = vec![false; self.lines.len()];
        while let Some(u) = q.pop_front() {
            for &(v, e) in &adj[u] {
                if used[e] {
                    continue;
                }
                if !counted[e] {
                    counted[e] = true;
                    reached += 1;
                }
                if !seen[v] {
                    seen[v] = true;
                    q.push_back(v);
                }
            }
        }
        if reached != left {
            return false;
        }
        // and the odd dots must allow a path starting here: none, or `at` and one other
        let odd: Vec<usize> = (0..self.dots.len()).filter(|&d| adj[d].iter().filter(|&&(_, e)| !used[e]).count() % 2 == 1).collect();
        odd.is_empty() || (odd.len() == 2 && odd.contains(&at))
    }

    /// The next line to draw from where the path ends, or how many lines to take back first.
    pub fn hint(&self, path: &[usize]) -> Result<Hint, String> {
        let order = self.walk(path)?;
        let adj = self.adj();
        let mut used = vec![false; self.lines.len()];
        for &e in &order {
            used[e] = true;
        }
        if order.len() == self.lines.len() {
            return Ok(Hint::Done);
        }
        if path.is_empty() {
            let (a, b) = self.lines[0];
            return Ok(Hint::Next(a, b));
        }
        // back off until the rest can be finished
        let mut k = 0;
        while k < order.len() {
            let at = path[path.len() - 1 - k];
            if self.finishable(&adj, &used, at) {
                break;
            }
            used[order[order.len() - 1 - k]] = false;
            k += 1;
        }
        if k > 0 {
            return Ok(Hint::Undo(k));
        }
        let at = *path.last().unwrap();
        // prefer a line that keeps the rest in one piece (Fleury)
        for &(v, e) in &adj[at] {
            if used[e] {
                continue;
            }
            used[e] = true;
            let ok = self.finishable(&adj, &used, v);
            used[e] = false;
            if ok {
                return Ok(Hint::Next(at, v));
            }
        }
        Err("No way on from here".into())
    }
}

#[derive(Debug, PartialEq)]
pub enum Hint {
    Next(usize, usize),
    Undo(usize),
    Done,
}

fn connected(set: &BTreeSet<(P, P)>) -> bool {
    let mut adj: HashMap<P, Vec<P>> = HashMap::new();
    for &(a, b) in set {
        adj.entry(a).or_default().push(b);
        adj.entry(b).or_default().push(a);
    }
    let Some(&start) = adj.keys().next() else { return false };
    let mut seen: HashSet<P> = HashSet::from([start]);
    let mut q = VecDeque::from([start]);
    while let Some(u) = q.pop_front() {
        for &v in &adj[&u] {
            if seen.insert(v) {
                q.push_back(v);
            }
        }
    }
    seen.len() == adj.len()
}

/// Days since 1970-01-01 for a YYYY-MM-DD date.
pub fn day_number(date: &str) -> Option<i64> {
    let mut it = date.split('-');
    let y: i64 = it.next()?.parse().ok()?;
    let m: i64 = it.next()?.parse().ok()?;
    let d: i64 = it.next()?.parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146097 + doe - 719468)
}

pub struct Palette {
    pub id: u32,
    pub name: &'static str,
    pub colors: [&'static str; 5],
    /// Stars needed, or a streak (negative = days in a row).
    pub need: i32,
}

pub const PALETTES: [Palette; 7] = [
    Palette { id: 1, name: "Marigold", colors: ["#F59E0B", "#EA580C", "#FDE047", "#DC2626", "#16A34A"], need: 0 },
    Palette { id: 2, name: "Holi", colors: ["#EC4899", "#8B5CF6", "#22D3EE", "#FACC15", "#22C55E"], need: 12 },
    Palette { id: 3, name: "Peacock", colors: ["#0E7490", "#1D4ED8", "#10B981", "#FBBF24", "#7C3AED"], need: 30 },
    Palette { id: 4, name: "Kolam White", colors: ["#FFFFFF", "#F5F5F4", "#FDE68A", "#FCA5A5", "#E7E5E4"], need: -7 },
    Palette { id: 5, name: "Lotus Pond", colors: ["#F472B6", "#FBCFE8", "#34D399", "#60A5FA", "#FDE68A"], need: 55 },
    Palette { id: 6, name: "Diya Night", colors: ["#FDBA74", "#FB923C", "#F43F5E", "#FDE047", "#FFF7ED"], need: 85 },
    Palette { id: 7, name: "Pongal", colors: ["#B91C1C", "#F97316", "#FDE047", "#65A30D", "#FFFFFF"], need: 120 },
];

pub const FREE_HINTS: u32 = 3;

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct DayRecord {
    pub date: String,
    pub stars: [u8; 3],
    pub secs: [u32; 3],
}

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Save {
    pub version: u32,
    pub level: u32,
    pub garden: Vec<u8>,
    pub days: Vec<DayRecord>,
    pub streak: u32,
    pub best_streak: u32,
    pub last_day: String,
    pub hints: u32,
    pub hints_day: String,
    pub palette: u32,
    pub drawn: u64,
}

pub struct Game {
    pub save: Save,
    dirty: bool,
}

pub fn stars_for(hints: u32) -> u8 {
    match hints {
        0 => 3,
        1 => 2,
        _ => 1,
    }
}

impl Game {
    pub fn load(json: Option<&str>) -> Game {
        let mut save: Save = json.and_then(|j| serde_json::from_str(j).ok()).unwrap_or_default();
        save.version = 1;
        if save.level == 0 {
            save.level = 1;
        }
        if save.palette == 0 {
            save.palette = 1;
        }
        Game { save, dirty: false }
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(&self.save).unwrap()
    }

    pub fn take_dirty(&mut self) -> bool {
        std::mem::take(&mut self.dirty)
    }

    fn puzzle(&self, args: &Value) -> Result<Puzzle, String> {
        if let Some(date) = args["date"].as_str() {
            day_number(date).ok_or("That date doesn't look right")?;
            let tier = args["tier"].as_u64().unwrap_or(0).min(2) as u32;
            return Ok(Puzzle::daily(date, tier));
        }
        let n = args["n"].as_u64().ok_or("Which puzzle?")? as u32;
        if n == 0 || n > self.save.level {
            return Err("That garden isn't open yet".into());
        }
        Ok(Puzzle::level(n))
    }

    fn total_stars(&self) -> u32 {
        let g: u32 = self.save.garden.iter().map(|&s| s as u32).sum();
        let d: u32 = self.save.days.iter().flat_map(|d| d.stars.iter()).map(|&s| s as u32).sum();
        g + d
    }

    fn unlocked(&self, p: &Palette) -> bool {
        if p.need >= 0 { self.total_stars() >= p.need as u32 } else { self.save.best_streak >= (-p.need) as u32 }
    }

    /// Free hints reset each day.
    fn refresh_hints(&mut self, today: Option<&str>) {
        if let Some(t) = today {
            if self.save.hints_day != t {
                self.save.hints_day = t.into();
                self.save.hints = self.save.hints.max(FREE_HINTS);
                self.dirty = true;
            }
        }
    }

    fn state(&self, today: Option<&str>) -> Value {
        let s = &self.save;
        let rec = today.and_then(|t| s.days.iter().find(|d| d.date == t)).cloned().unwrap_or_default();
        let streak = match (today.and_then(day_number), day_number(&s.last_day)) {
            (Some(t), Some(l)) if t - l <= 1 => s.streak,
            (None, _) => s.streak,
            _ => 0,
        };
        let palettes: Vec<Value> = PALETTES
            .iter()
            .map(|p| json!({"id": p.id, "name": p.name, "colors": p.colors, "unlocked": self.unlocked(p),
                "need": if p.need >= 0 { format!("{} stars", p.need) } else { format!("{}-day streak", -p.need) }}))
            .collect();
        // the last two weeks, for the streak calendar
        let week: Vec<Value> = match today.and_then(day_number) {
            Some(t) => (0..14)
                .rev()
                .map(|i| {
                    let n = t - i;
                    let d = s.days.iter().find(|d| day_number(&d.date) == Some(n));
                    json!(d.map(|d| d.stars.iter().filter(|&&x| x > 0).count()).unwrap_or(0))
                })
                .collect(),
            None => vec![],
        };
        json!({
            "level": s.level,
            "garden": s.garden,
            "stars": self.total_stars(),
            "today": {"stars": rec.stars, "secs": rec.secs},
            "streak": streak,
            "bestStreak": s.best_streak,
            "hints": s.hints,
            "palette": s.palette,
            "palettes": palettes,
            "recent": week,
            "drawn": s.drawn,
        })
    }

    pub fn dispatch(&mut self, cmd: &str, args: &Value) -> Result<Value, String> {
        let today = args["today"].as_str();
        self.refresh_hints(today);
        match cmd {
            "state" => Ok(self.state(today)),
            "puzzle" => Ok(serde_json::to_value(self.puzzle(args)?).unwrap()),
            // a finished design for the title screen, never one that can be played
            "showcase" => {
                let k = args["k"].as_u64().unwrap_or(0);
                Ok(serde_json::to_value(Puzzle::make("show".into(), String::new(), 0x5_40_0000 + k * 7, 4, (5, 7), 40, 60)).unwrap())
            }
            "hint" => {
                let p = self.puzzle(args)?;
                let path: Vec<usize> = serde_json::from_value(args["path"].clone()).map_err(|_| "Bad path")?;
                if self.save.hints == 0 {
                    return Err("No hints left today".into());
                }
                let h = p.hint(&path)?;
                // only a line to draw costs a hint; "take some back first" is free
                if matches!(h, Hint::Next(..)) {
                    self.save.hints -= 1;
                    self.dirty = true;
                }
                Ok(match h {
                    Hint::Next(a, b) => json!({"next": [a, b], "hints": self.save.hints}),
                    Hint::Undo(k) => json!({"undo": k, "hints": self.save.hints}),
                    Hint::Done => json!({"done": true, "hints": self.save.hints}),
                })
            }
            "check" => {
                // is the drawing so far still finishable? (no hint spent)
                let p = self.puzzle(args)?;
                let path: Vec<usize> = serde_json::from_value(args["path"].clone()).map_err(|_| "Bad path")?;
                let order = p.walk(&path)?;
                let h = p.hint(&path)?;
                Ok(json!({"drawn": order.len(), "stuck": matches!(h, Hint::Undo(_))}))
            }
            "grant_hint" => {
                self.save.hints += 1;
                self.dirty = true;
                Ok(json!({"hints": self.save.hints}))
            }
            "finish" => {
                let p = self.puzzle(args)?;
                let path: Vec<usize> = serde_json::from_value(args["path"].clone()).map_err(|_| "Bad path")?;
                let order = p.walk(&path)?;
                if order.len() != p.lines.len() {
                    return Err("Some lines are still to draw".into());
                }
                let hints = args["hints"].as_u64().unwrap_or(0) as u32;
                let secs = args["secs"].as_u64().unwrap_or(0) as u32;
                let stars = stars_for(hints);
                let before: Vec<u32> = PALETTES.iter().filter(|q| self.unlocked(q)).map(|q| q.id).collect();
                let s = &mut self.save;
                s.drawn += p.lines.len() as u64;
                let best;
                let mut streak_up = false;
                let mut bloom = false;
                if let Some(date) = args["date"].as_str() {
                    let tier = args["tier"].as_u64().unwrap_or(0).min(2) as usize;
                    let i = match s.days.iter().position(|d| d.date == date) {
                        Some(i) => i,
                        None => {
                            s.days.push(DayRecord { date: date.into(), ..Default::default() });
                            s.days.len() - 1
                        }
                    };
                    let rec = &mut s.days[i];
                    best = stars > rec.stars[tier];
                    rec.stars[tier] = rec.stars[tier].max(stars);
                    if rec.secs[tier] == 0 || secs < rec.secs[tier] {
                        rec.secs[tier] = secs;
                    }
                    bloom = rec.stars.iter().all(|&x| x > 0);
                    if s.last_day != date {
                        let (t, l) = (day_number(date).unwrap_or(0), day_number(&s.last_day));
                        s.streak = if l == Some(t - 1) { s.streak + 1 } else { 1 };
                        s.last_day = date.into();
                        s.best_streak = s.best_streak.max(s.streak);
                        streak_up = true;
                    }
                    // keep a year of days
                    if s.days.len() > 400 {
                        s.days.remove(0);
                    }
                } else {
                    let n = args["n"].as_u64().unwrap_or(1) as usize;
                    if s.garden.len() < n {
                        s.garden.resize(n, 0);
                    }
                    best = stars > s.garden[n - 1];
                    s.garden[n - 1] = s.garden[n - 1].max(stars);
                    if n as u32 == s.level {
                        s.level += 1;
                    }
                }
                self.dirty = true;
                let unlocked: Vec<Value> = PALETTES
                    .iter()
                    .filter(|q| self.unlocked(q) && !before.contains(&q.id))
                    .map(|q| json!({"id": q.id, "name": q.name}))
                    .collect();
                Ok(json!({"stars": stars, "best": best, "streak": self.save.streak, "streakUp": streak_up, "bloom": bloom,
                    "unlocked": unlocked, "lines": p.lines.len(), "secs": secs, "state": self.state(today)}))
            }
            "palette" => {
                let id = args["id"].as_u64().ok_or("Which colours?")? as u32;
                let p = PALETTES.iter().find(|p| p.id == id).ok_or("No such colours")?;
                if !self.unlocked(p) {
                    return Err("Those colours aren't open yet".into());
                }
                self.save.palette = id;
                self.dirty = true;
                Ok(self.state(today))
            }
            "reset" => {
                *self = Game::load(None);
                self.dirty = true;
                self.refresh_hints(today);
                Ok(self.state(today))
            }
            _ => Err(format!("Unknown command {cmd}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn even(p: &Puzzle) -> bool {
        let mut deg = vec![0; p.dots.len()];
        for &(a, b) in &p.lines {
            deg[a] += 1;
            deg[b] += 1;
        }
        deg.iter().all(|d| d % 2 == 0)
    }

    fn symmetric(p: &Puzzle) -> bool {
        let set: HashSet<(P, P)> = p.lines.iter().map(|&(a, b)| norm(p.dots[a], p.dots[b])).collect();
        (0..8).all(|g| set.iter().all(|&(a, b)| set.contains(&norm(sym(a, g), sym(b, g)))))
    }

    /// Solves by following hints from dot 0 of the first line; returns the full path.
    fn solve(p: &Puzzle) -> Vec<usize> {
        let mut path = vec![p.lines[0].0];
        loop {
            match p.hint(&path).unwrap() {
                Hint::Next(_, b) => path.push(b),
                Hint::Done => return path,
                Hint::Undo(k) => panic!("solver needed to undo {k}"),
            }
        }
    }

    #[test]
    fn puzzles_are_traceable_symmetric_and_sized() {
        for d in 1..=20 {
            let date = format!("2027-01-{d:02}");
            for tier in 0..3 {
                let p = Puzzle::daily(&date, tier);
                assert!(even(&p), "{} not even", p.key);
                assert!(symmetric(&p), "{} not symmetric", p.key);
                let path = solve(&p);
                assert_eq!(p.walk(&path).unwrap().len(), p.lines.len());
                let (lo, hi) = [(12, 22), (22, 38), (36, 60)][tier as usize];
                assert!(p.lines.len() >= lo && p.lines.len() <= hi, "{} has {} lines", p.key, p.lines.len());
            }
        }
        for n in 1..=60 {
            let p = Puzzle::level(n);
            assert!(even(&p) && symmetric(&p));
            assert_eq!(p.walk(&solve(&p)).unwrap().len(), p.lines.len());
        }
        // same date, same puzzle; different date, different puzzle
        assert_eq!(Puzzle::daily("2027-01-05", 1).lines, Puzzle::daily("2027-01-05", 1).lines);
        assert_ne!(Puzzle::daily("2027-01-05", 1).lines, Puzzle::daily("2027-01-06", 1).lines);
        // garden levels grow
        assert!(Puzzle::level(50).lines.len() > Puzzle::level(2).lines.len());
    }

    #[test]
    fn walking_and_hints() {
        let p = Puzzle::level(5);
        let (a, b) = p.lines[0];
        assert!(p.walk(&[a, b]).is_ok());
        assert!(p.walk(&[a, b, a]).is_err() || p.lines.iter().filter(|&&(x, y)| (x, y) == (a, b) || (x, y) == (b, a)).count() > 1);
        // walking off the board or along nothing is refused
        assert!(p.walk(&[a, 9999]).is_err());
        // a dead end is noticed: draw greedily until stuck, then the hint says how far to undo
        let adj = p.adj();
        let mut path = vec![a];
        let mut used = vec![false; p.lines.len()];
        loop {
            let at = *path.last().unwrap();
            match adj[at].iter().find(|&&(_, e)| !used[e]) {
                Some(&(v, e)) => {
                    used[e] = true;
                    path.push(v);
                }
                None => break,
            }
        }
        match p.hint(&path).unwrap() {
            Hint::Done => assert_eq!(p.walk(&path).unwrap().len(), p.lines.len()),
            Hint::Undo(k) => {
                assert!(k >= 1);
                let back = &path[..path.len() - k];
                assert!(matches!(p.hint(back).unwrap(), Hint::Next(..)));
            }
            Hint::Next(..) => panic!("greedy walk ended with lines still reachable"),
        }
    }

    #[test]
    fn daily_streaks_hints_and_stars() {
        let mut g = Game::load(None);
        let st = g.dispatch("state", &json!({"today": "2027-01-10"})).unwrap();
        assert_eq!(st["hints"], 3);
        let p = Puzzle::daily("2027-01-10", 0);
        let path = solve(&p);
        let r = g.dispatch("finish", &json!({"date": "2027-01-10", "tier": 0, "path": path, "hints": 0, "secs": 40, "today": "2027-01-10"})).unwrap();
        assert_eq!(r["stars"], 3);
        assert_eq!(r["streak"], 1);
        assert_eq!(r["streakUp"], true);
        assert_eq!(r["bloom"], false);
        // the other two the same day: no new streak day, and all three = bloom
        for tier in 1..3 {
            let p = Puzzle::daily("2027-01-10", tier);
            let r = g.dispatch("finish", &json!({"date": "2027-01-10", "tier": tier, "path": solve(&p), "hints": 1, "today": "2027-01-10"})).unwrap();
            assert_eq!(r["streak"], 1);
            assert_eq!(r["stars"], 2);
            if tier == 2 {
                assert_eq!(r["bloom"], true);
            }
        }
        // next day continues, a gap restarts
        let p = Puzzle::daily("2027-01-11", 0);
        g.dispatch("finish", &json!({"date": "2027-01-11", "tier": 0, "path": solve(&p), "today": "2027-01-11"})).unwrap();
        assert_eq!(g.save.streak, 2);
        let st = g.dispatch("state", &json!({"today": "2027-01-13"})).unwrap();
        assert_eq!(st["streak"], 0);
        assert_eq!(g.save.best_streak, 2);
        // an unfinished drawing isn't accepted
        let p = Puzzle::daily("2027-01-13", 1);
        assert!(g.dispatch("finish", &json!({"date": "2027-01-13", "tier": 1, "path": [p.lines[0].0, p.lines[0].1]})).is_err());
    }

    #[test]
    fn hints_are_spent_and_reset_daily() {
        let mut g = Game::load(None);
        let p = Puzzle::level(1);
        let start = vec![p.lines[0].0];
        for left in (0..3).rev() {
            let r = g.dispatch("hint", &json!({"n": 1, "path": start, "today": "2027-02-01"})).unwrap();
            assert_eq!(r["hints"], left);
            assert!(r["next"].is_array());
        }
        assert!(g.dispatch("hint", &json!({"n": 1, "path": start, "today": "2027-02-01"})).is_err());
        g.dispatch("grant_hint", &json!({"today": "2027-02-01"})).unwrap();
        assert_eq!(g.save.hints, 1);
        let st = g.dispatch("state", &json!({"today": "2027-02-02"})).unwrap();
        assert_eq!(st["hints"], 3);
        // checking a drawing doesn't spend hints
        g.dispatch("check", &json!({"n": 1, "path": start, "today": "2027-02-02"})).unwrap();
        assert_eq!(g.save.hints, 3);
    }

    #[test]
    fn garden_and_palettes() {
        let mut g = Game::load(None);
        assert!(g.dispatch("puzzle", &json!({"n": 2})).is_err());
        for n in 1..=4 {
            let p = Puzzle::level(n);
            g.dispatch("finish", &json!({"n": n, "path": solve(&p), "hints": 0})).unwrap();
        }
        assert_eq!(g.save.level, 5);
        assert_eq!(g.total_stars(), 12);
        assert!(g.dispatch("palette", &json!({"id": 3})).is_err());
        let r = g.dispatch("palette", &json!({"id": 2})).unwrap();
        assert_eq!(r["palette"], 2);
        let g2 = Game::load(Some(&g.to_json()));
        assert_eq!(g2.save.level, 5);
        assert_eq!(g2.save.palette, 2);
        g.dispatch("reset", &json!({})).unwrap();
        assert_eq!(g.save.level, 1);
        assert_eq!(g.save.palette, 1);
    }

    #[test]
    fn dates() {
        assert_eq!(day_number("1970-01-01"), Some(0));
        assert_eq!(day_number("2027-03-01").unwrap() - day_number("2027-02-28").unwrap(), 1);
    }
}
