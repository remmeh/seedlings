import assert from 'node:assert/strict';
import test from 'node:test';
import { Game, WIDTH, HEIGHT, cell, point } from '../src/engine.js';

function fixture() {
  const game = new Game({ seed: 42 });
  game.players = [game.players[0]];
  const player = game.players[0];
  player.position = cell(2, 2);
  player.location = point(player.position);
  game.land = new Set();
  game.owners = new Map();
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    game.land.add(cell(x, y));
    if (x <= 2 && y <= 2) game.owners.set(cell(x, y), 0);
  }
  return { game, player };
}

test('leaving and returning by a diagonal loop captures the enclosed cells', () => {
  const { game, player } = fixture();
  for (const [x, y] of [[3,3],[4,4],[5,3],[6,2],[5,1],[4,0],[3,1],[2,2]]) {
    assert.equal(game.move(player, cell(x, y)), true);
  }
  assert.equal(game.owners.get(cell(4, 2)), 0);
  assert.equal(game.owners.has(cell(7, 2)), false);
  assert.equal(player.trail.length, 0);
  assert.equal(game.events[0].type, 'capture');
});

test('crossing a diagonal trail between cells returns the owner home', () => {
  const { game, player } = fixture();
  assert.ok(game.move(player, cell(3,3)));
  assert.ok(game.move(player, cell(2,3)));
  assert.equal(game.move(player, cell(3,2)), false);
  assert.equal(game.owners.get(player.position), 0);
  assert.equal(player.trail.length, 0);
  assert.equal(game.events[0].type, 'snip');
});

test('touch targeting stops on arrival and releases without drift', () => {
  const { game, player } = fixture();
  const target = { x: 7.1, y: 5.2 };
  for (let i = 0; i < 60; i++) game.update(1 / 120, { target });
  assert.ok(Math.hypot(target.x - player.location.x, target.y - player.location.y) < 1e-6);
  const location = player.location;
  game.update(0.08);
  assert.deepEqual(player.location, location);
});

test('heading slides along the shore instead of leaving the arena', () => {
  const { game, player } = fixture();
  player.position = cell(11,2);
  player.location = point(player.position);
  for (let i = 0; i < 24; i++) game.update(1/60, { heading: { x: 1, y: 1 } });
  assert.ok(game.land.has(player.position));
  assert.ok(player.location.x < 11.5);
  assert.ok(player.location.y > 6);
});

test('restarting a seed restores the island and spawn territories', () => {
  const first = new Game({ seed: 251, fruit: 2 });
  const second = new Game({ seed: 251, fruit: 2 });
  assert.deepEqual(first.land, second.land);
  assert.deepEqual(first.owners, second.owners);
  assert.equal(first.players[0].fruit, 2);
});

test('rivals use sub-cell routes and the round ends once at sixty seconds', () => {
  const game = new Game({ seed: 19 });
  game.update(1/60);
  for (const rival of game.players.slice(1)) {
    assert.ok(rival.route.length > 60);
    const first = rival.route[0], next = rival.route[1];
    assert.ok(Math.hypot(first.x - next.x, first.y - next.y) < 0.31);
  }
  for (let tick = 0; tick < 3602; tick++) game.update(1/60);
  assert.equal(game.elapsed, 60);
  assert.equal(game.finished, true);
  assert.deepEqual(game.events.filter(e => e.type === 'finished'), [{ type: 'finished', timeout: true }]);
  assert.ok([...game.owners.keys()].every(id => game.land.has(id)));
  assert.ok(game.owners.size < WIDTH * HEIGHT);
});
