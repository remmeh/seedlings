// Simulation coordinates are independent of the renderer and device.
export const WIDTH = 128;
export const HEIGHT = 96;
export const ROUND_SECONDS = 60;
export const fruits = [
  { name: 'Melon', emoji: '🍉', color: '#e77b86', dark: '#ae495d' },
  { name: 'Clementine', emoji: '🍊', color: '#edb26f', dark: '#b87936' },
  { name: 'Blue', emoji: '🫐', color: '#a8a3d6', dark: '#6c629f' },
  { name: 'Kiwi', emoji: '🥝', color: '#a6bf7a', dark: '#69874d' },
];
const directions = [[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1],[-1,0],[-1,1]];
export const cell = (x, y) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT ? y * WIDTH + x : -1;
export const point = id => ({ x: id % WIDTH, y: Math.floor(id / WIDTH) });
const at = ({ x, y }) => cell(Math.round(x), Math.round(y));
const add = (a, b, scale = 1) => ({ x: a.x + b.x * scale, y: a.y + b.y * scale });
const subtract = (a, b) => add(a, b, -1);
const length = p => Math.hypot(p.x, p.y);
const unit = p => {
  const size = length(p);
  return size > 1e-6 ? { x: p.x / size, y: p.y / size } : null;
};
const adjacent = (a, b) => {
  const offset = subtract(point(a), point(b));
  return a !== b && Math.abs(offset.x) <= 1 && Math.abs(offset.y) <= 1;
};
const neighbors = id => {
  const { x, y } = point(id);
  return directions.map(([dx, dy]) => cell(x + dx, y + dy));
};
const distance = (a, b) => {
  const d = subtract(point(a), point(b));
  return Math.abs(d.x) + Math.abs(d.y);
};

export class Game {
  constructor({ seed = Math.floor(Math.random() * 2 ** 32), level = 1, fruit = 0 } = {}) {
    this.seed = seed;
    this.randomState = seed >>> 0;
    this.level = level;
    this.elapsed = 0;
    this.finished = false;
    this.revision = 0;
    this.events = [];
    this.land = new Set();
    this.owners = new Map();
    const phase = this.random() * 6.28;
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
      const nx = (x - 63.5) / 58, ny = (y - 47.5) / 42;
      const angle = Math.atan2(ny, nx);
      const edge = 0.91 + 0.065 * Math.sin(3 * angle + phase)
        + 0.045 * Math.cos(5 * angle - phase) + 0.025 * Math.sin(7 * angle + phase);
      if (Math.hypot(nx, ny) < edge) this.land.add(cell(x, y));
    }
    const lineup = [fruit, ...fruits.keys()].filter((value, i, all) => all.indexOf(value) === i);
    this.players = [[40,34],[88,62],[40,62],[88,34]].map(([x, y], id) => {
      const start = cell(x,y);
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        const home = cell(x + dx, y + dy);
        if (dx * dx + dy * dy <= 44 && this.land.has(home)) this.owners.set(home, id);
      }
      return { id, fruit: lineup[id], position: start, location: point(start),
        trail: [], trace: [], traceRevision: 0, anchor: null, route: [], protection: 0 };
    });
  }

  random() {
    let x = this.randomState = (this.randomState + 0x6d2b79f5) >>> 0;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  }

  get timeRemaining() { return Math.max(0, ROUND_SECONDS - this.elapsed); }
  get counts() {
    const totals = this.players.map(() => 0);
    for (const owner of this.owners.values()) totals[owner]++;
    return totals;
  }

  update(dt, { heading, target } = {}) {
    if (this.finished) return;
    const delta = Math.min(Math.max(dt, 0), 0.08, this.timeRemaining);
    this.elapsed += delta;
    for (const player of this.players) {
      player.protection = Math.max(0, player.protection - delta);
      if (player.id === 0) {
        const offset = target ? subtract(target, player.location) : heading;
        const motion = offset && unit(offset);
        if (motion) this.advance(player, motion, target ? Math.min(18 * delta, length(offset)) : 18 * delta);
        continue;
      }
      if (!player.route.length) this.planBot(player);
      let remaining = Math.min(14.6, 10 + this.level * 0.6) * delta;
      while (remaining > 1e-6 && player.route.length) {
        const waypoint = player.route[0];
        const offset = subtract(waypoint, player.location);
        const motion = unit(offset);
        if (!motion) { player.route.shift(); continue; }
        const travel = Math.min(remaining, length(offset));
        if (!this.advance(player, motion, travel)) { player.route = []; break; }
        player.facing = motion;
        remaining -= travel;
        if (travel >= length(offset) - 1e-6) player.route.shift();
      }
    }
    if (this.owners.size === this.land.size || this.timeRemaining === 0) {
      this.finished = true;
      this.events.push({ type: 'finished', timeout: this.timeRemaining === 0 });
    }
  }

  advance(player, heading, travel) {
    const steps = Math.ceil(travel / 0.2);
    for (let i = 0; i < steps; i++) {
      const origin = player.location;
      const desired = add(origin, heading, travel / steps);
      const next = player.id === 0 ? this.slide(origin, desired) : desired;
      if (next.x === origin.x && next.y === origin.y) continue;
      if (at(next) !== player.position && !this.move(player, at(next), origin)) return false;
      player.location = next;
      if (player.trail.length) {
        player.trace.push(next);
        player.traceRevision++;
      }
    }
    return true;
  }

  shoreCoverage({ x, y }) {
    const weight = distance => {
      const d = Math.abs(distance);
      return d < 0.5 ? 0.75 - d * d : 0.5 * Math.max(0, 1.5 - d) ** 2;
    };
    let coverage = 0;
    for (let cx = Math.floor(x) - 1; cx <= Math.floor(x) + 2; cx++)
      for (let cy = Math.floor(y) - 1; cy <= Math.floor(y) + 2; cy++)
        if (this.land.has(cell(cx, cy))) coverage += weight(x - cx) * weight(y - cy);
    return coverage;
  }

  slide(origin, desired) {
    const clearance = Math.min(0.76, this.shoreCoverage(origin));
    const allowed = p => this.land.has(at(p)) && this.shoreCoverage(p) >= clearance - 1e-9;
    const gradient = ({ x,y }) => ({
      x: (this.shoreCoverage({ x: x + 0.01, y }) - this.shoreCoverage({ x: x - 0.01, y })) / 0.02,
      y: (this.shoreCoverage({ x, y: y + 0.01 }) - this.shoreCoverage({ x, y: y - 0.01 })) / 0.02,
    });
    let location = origin, motion = subtract(desired, origin);
    for (let attempt = 0; attempt < 3; attempt++) {
      const end = add(location, motion);
      if (allowed(end)) return end;
      let low = 0, high = 1;
      for (let i = 0; i < 14; i++) {
        const mid = (low + high) / 2;
        if (allowed(add(location, motion, mid))) low = mid; else high = mid;
      }
      location = add(location, motion, low);
      const normal = unit(gradient(location));
      if (!normal) break;
      motion = add({ x: 0, y: 0 }, motion, 1 - low);
      const inward = motion.x * normal.x + motion.y * normal.y;
      if (inward < 0) motion = add(motion, normal, -inward);
      if (!unit(motion)) break;
      let candidate = add(location, motion);
      for (let i = 0; i < 6; i++) {
        if (allowed(candidate)) {
          const offset = subtract(candidate, origin);
          const bounded = add(origin, offset, Math.min(1, length(subtract(desired, origin)) / Math.max(length(offset), 1e-6)));
          if (allowed(bounded)) return bounded;
        }
        const inwardGradient = gradient(candidate);
        const normal = unit(inwardGradient);
        if (!normal) break;
        const correction = Math.min(0.1, Math.max(1e-7, clearance - this.shoreCoverage(candidate) + 1e-7) / length(inwardGradient));
        candidate = add(candidate, normal, correction);
      }
    }
    return location;
  }

  move(player, next, origin = player.location) {
    if (this.finished || !this.land.has(next) || !adjacent(player.position, next)) return false;
    const intersects = rival => rival.trail.includes(next) || this.crosses(rival, player.position, next);
    for (const rival of this.players) {
      if (rival !== player && rival.protection === 0 && intersects(rival)) this.reset(rival);
    }
    if (intersects(player)) { this.reset(player); return false; }
    const previous = player.position;
    player.position = next;
    player.location = point(next);
    if (this.owners.get(next) === player.id) {
      if (player.trail.length) this.capture(player, next);
    } else {
      if (!player.trail.length) {
        player.anchor = previous;
        player.trace = [origin];
        player.traceRevision++;
      }
      player.trail.push(next);
    }
    return true;
  }

  crosses(player, start, end) {
    const a = point(start), b = point(end);
    if (a.x === b.x || a.y === b.y || player.anchor === null) return false;
    let previous = player.anchor;
    for (const current of player.trail) {
      const p = point(previous), q = point(current);
      if (previous !== start && current !== start && p.x !== q.x && p.y !== q.y
        && p.x + q.x === a.x + b.x && p.y + q.y === a.y + b.y) return true;
      previous = current;
    }
    return false;
  }

  clearTrail(player) {
    player.trail = [];
    player.trace = [];
    player.traceRevision++;
    player.anchor = null;
  }

  capture(player, home) {
    const homePath = this.path(home, player.anchor, id => this.owners.get(id) === player.id);
    const claimed = new Set(player.trail);
    if (homePath) {
      const polygon = [...player.trail, ...homePath].map(point);
      for (const id of this.land) if (inside(point(id), polygon)) claimed.add(id);
    }
    let amount = 0;
    for (const id of claimed) {
      if (this.owners.get(id) !== player.id) amount++;
      this.owners.set(id, player.id);
    }
    this.clearTrail(player);
    this.revision++;
    this.events.push({ type: 'capture', id: player.id, amount });
    const owners = new Set(this.owners.values());
    for (const rival of this.players) if (!owners.has(rival.id)) this.reset(rival);
  }

  reset(player) {
    this.clearTrail(player);
    player.route = [];
    let home, nearest = Infinity;
    for (const [id, owner] of this.owners) {
      const gap = distance(id, player.position);
      if (owner === player.id && gap < nearest) { home = id; nearest = gap; }
    }
    if (home === undefined) {
      const available = [...this.land].filter(id => !this.owners.has(id));
      const cells = available.length ? available : [...this.land];
      home = cells[Math.floor(this.random() * cells.length)];
      for (const id of [home, ...neighbors(home)]) if (this.land.has(id)) this.owners.set(id, player.id);
      this.revision++;
    }
    player.position = home;
    player.location = point(home);
    player.protection = 1.5;
    this.events.push({ type: 'snip', id: player.id });
  }

  path(start, end, allowed) {
    if (start === end) return [start];
    const queue = [start], parents = new Map([[start, null]]);
    for (let i = 0; i < queue.length; i++) for (const next of neighbors(queue[i])) {
      if (!this.land.has(next) || parents.has(next) || !allowed(next)) continue;
      parents.set(next, queue[i]);
      if (next === end) {
        const path = [];
        for (let cursor = next; cursor !== null; cursor = parents.get(cursor)) path.push(cursor);
        return path.reverse();
      }
      queue.push(next);
    }
    return null;
  }

  roundedRoute(cells) {
    const original = cells.map(point);
    let rounded = original;
    for (let pass = 0; pass < 2; pass++) {
      const next = [rounded[0]];
      for (let i = 1; i < rounded.length; i++) {
        const from = rounded[i - 1], offset = subtract(rounded[i], from);
        next.push(add(from, offset, 0.25), add(from, offset, 0.75));
      }
      next.push(rounded.at(-1));
      rounded = next;
    }
    const source = rounded.every(p => this.land.has(at(p))) ? rounded : original;
    const route = [];
    for (let i = 1; i < source.length; i++) {
      const from = source[i - 1], offset = subtract(source[i], from);
      const steps = Math.max(1, Math.ceil(length(offset) / 0.3));
      for (let step = 1; step <= steps; step++) route.push(add(from, offset, step / steps));
    }
    return route;
  }

  planBot(player) {
    const entry = player.facing ? Math.atan2(player.facing.y, player.facing.x) : this.random() * 2 * Math.PI;
    for (let attempt = 0; attempt < 32; attempt++) {
      const rx = 5 + this.random() * 11, ry = 5 + this.random() * 9;
      const sign = this.random() < 0.5 ? 1 : -1;
      const rotation = entry - sign * Math.PI / 2;
      const segments = Math.ceil(2 * Math.PI * Math.max(rx, ry) / 0.3);
      const route = Array.from({ length: segments }, (_, index) => {
        const angle = sign * 2 * Math.PI * (index + 1) / segments;
        const x = rx * (Math.cos(angle) - 1), y = ry * Math.sin(angle);
        return add(player.location, {
          x: x * Math.cos(rotation) - y * Math.sin(rotation),
          y: x * Math.sin(rotation) + y * Math.cos(rotation),
        });
      });
      if (route.every(p => this.land.has(at(p))) && route.some(p => this.owners.get(at(p)) !== player.id)) {
        player.route = route;
        return;
      }
    }
    const targets = [...this.land].filter(id => !this.owners.has(id))
      .sort((a, b) => distance(a, player.position) - distance(b, player.position));
    for (const target of targets.slice(0, 16)) {
      const out = this.path(player.position, target, () => true);
      if (!out) continue;
      const blocked = new Set(out.slice(1, -1));
      const back = this.path(target, player.position, id => !blocked.has(id));
      if (back) { player.route = this.roundedRoute([...out, ...back.slice(1)]); return; }
    }
    const homes = [...this.owners].filter(([, owner]) => owner === player.id);
    if (homes.length) {
      const [destination] = homes[Math.floor(this.random() * homes.length)];
      const route = this.path(player.position, destination, id => !player.trail.includes(id));
      if (route) player.route = this.roundedRoute(route);
    }
  }
}

function inside(p, polygon) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y)
      && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}
