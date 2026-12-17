import { Game, fruits } from './engine.js';
import { Board, fruitArt } from './render.js';

const $ = id => document.getElementById(id);
const settingsKey = 'seedlings.web.settings';
const storage = {
  get() { try { return JSON.parse(localStorage.getItem(settingsKey)) ?? {}; } catch { return {}; } },
  set(value) { try { localStorage.setItem(settingsKey, JSON.stringify(value)); } catch { /* Storage may be disabled. */ } },
};
const prefs = { selected: 0, sound: true, haptics: true, joystick: true, best: 0, ...storage.get() };
const persist = () => storage.set(prefs);
const native = globalThis.webkit?.messageHandlers?.seedlings;
const send = (action, detail) => native?.postMessage({ action, detail });
const art = fruits.map((_, index) => fruitArt(index).toDataURL());
const keys = new Set();
const directionKeys = new Set(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown','w','a','s','d']);
let board, game, appearances, leader = 0, revision = -1;
let target, boardPointer, stickPointer, stickHeading, draft, noticeTimer;
let lastFrame = 0, second = 60, lastStep = 0, inputVersion = 0;

function notice(text) {
  $('notice').textContent = text;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 4500);
}

function characterInfo(character) {
  const color = '#' + character.territoryHex.toString(16).padStart(6, '0');
  const dark = '#' + [16,8,0].map(shift =>
    Math.round(((character.territoryHex >> shift) & 255) * 0.52).toString(16).padStart(2,'0')).join('');
  return { name: character.name, color, dark, image: 'data:image/png;base64,' + character.pngData };
}

function select(selection) {
  prefs.selected = selection;
  persist();
  if (native) send('selection', selection === 'custom');
  renderPicker();
}

function renderPicker() {
  if (prefs.selected === 'custom' && !prefs.character) prefs.selected = 0;
  if (!fruits[prefs.selected] && prefs.selected !== 'custom') prefs.selected = 0;
  const choices = fruits.map((fruit, index) => ({ ...fruit, image: art[index], value: index }));
  if (prefs.character) choices.push({ ...characterInfo(prefs.character), value: 'custom' });
  const active = choices.find(choice => choice.value === prefs.selected);
  if (native) $('create').textContent = prefs.character ? 'Customize your character' : 'Create your own character';
  $('picker').replaceChildren(...choices.map(choice => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', choice.name);
    button.setAttribute('aria-pressed', String(choice.value === prefs.selected));
    button.addEventListener('click', () => select(choice.value));
    button.append(badge(choice));
    return button;
  }));
  $('previewFruit').src = active.image;
  $('previewFruit').classList.toggle('pixel', active.value === 'custom');
  $('previewPatch').style.backgroundColor = active.color;
  $('selection').textContent = 'Selected: ' + active.name;
  $('best').textContent = prefs.best ? 'Your best harvest: ' + prefs.best.toFixed(1) + '% of the island' : '';
}

function badge(appearance) {
  const image = new Image();
  image.alt = '';
  image.src = appearance.image;
  if (appearance.image.startsWith('data:image/png')) image.className = 'pixel';
  return image;
}

function refreshScores() {
  const counts = game.counts;
  const ids = counts.map((_, id) => id).sort((a, b) => counts[b] - counts[a] || a - b);
  leader = ids[0];
  const score = id => (counts[id] * 100 / game.land.size).toFixed(1) + '%';
  $('scores').replaceChildren(...ids.map(id => {
    const row = document.createElement('span');
    row.className = 'score';
    row.setAttribute('aria-label', (id === 0 ? 'You' : appearances[id].name) + ', ' + score(id));
    row.append(badge(appearances[id]), score(id), id === leader ? ' ♛' : '');
    return row;
  }));
  $('claimed').value = game.owners.size / game.land.size;
  revision = game.revision;
  return { ids, score };
}

function clearInput() {
  boardPointer = stickPointer = target = stickHeading = null;
  keys.clear();
  $('knob').style.transform = '';
}

function openDialog(id) {
  clearInput();
  $(id).showModal();
}

async function start(level = 1, seed) {
  const request = ++inputVersion;
  sound.unlock();
  const selected = prefs.selected;
  const custom = selected === 'custom' && prefs.character ? characterInfo(prefs.character) : null;
  let image;
  if (custom) {
    image = new Image();
    image.src = custom.image;
    try { await image.decode(); } catch {
      notice('That sprite couldn’t be loaded. Please select another character.');
      return;
    }
  }
  if (request !== inputVersion) return;
  try { board ??= new Board($('board')); } catch {
    notice('Seedlings needs WebGL 2. Try a browser with hardware acceleration enabled.');
    return;
  }
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  clearInput();
  game = new Game({ level, seed, fruit: custom ? 0 : selected });
  appearances = game.players.map(({ fruit }, id) => id === 0 && custom ? custom : { ...fruits[fruit], image: art[fruit] });
  $('menu').hidden = true;
  $('game').hidden = false;
  $('level').textContent = 'ISLAND ' + level;
  $('status').textContent = 'Leave home, make a loop, come back.';
  $('clock').textContent = '1:00';
  $('clock').classList.remove('urgent');
  second = 60;
  lastStep = -1;
  lastFrame = 0;
  board.start(game, appearances, image);
  refreshScores();
  board.draw(game, leader);
}

function returnToMenu() {
  inputVersion++;
  game = null;
  clearInput();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  $('game').hidden = true;
  $('menu').hidden = false;
  renderPicker();
}

function finish(timeout) {
  const { ids, score } = refreshScores();
  prefs.best = Math.max(prefs.best, game.counts[0] * 100 / game.land.size);
  send('best', prefs.best);
  persist();
  $('winner').textContent = leader === 0 ? 'A fruitful victory!' : appearances[leader].name + ' wins!';
  $('result').textContent = (timeout ? 'Time’s up. ' : 'Every patch has a home. ') + 'You claimed ' + score(0) + ' of the island.';
  $('ranking').replaceChildren(...ids.map(id => {
    const li = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'rank-entry';
    const icon = badge(appearances[id]);
    icon.classList.add('rank-icon');
    const value = document.createElement('strong');
    value.textContent = score(id);
    row.append(icon, id === 0 ? 'You' : appearances[id].name, value);
    li.append(row);
    return li;
  }));
  openDialog('results');
}

function vibrate(kind) {
  if (prefs.haptics) send('haptic', kind);
}

function frame(time) {
  requestAnimationFrame(frame);
  if (!game || game.finished || document.hidden || document.querySelector('dialog[open]')) {
    lastFrame = 0;
    return;
  }
  const dt = lastFrame ? (time - lastFrame) / 1000 : 0;
  lastFrame = time;
  const key = (...list) => Number(list.some(value => keys.has(value)));
  const heading = stickHeading ?? { x: key('ArrowRight','d') - key('ArrowLeft','a'), y: key('ArrowUp','w') - key('ArrowDown','s') };
  const before = game.players[0].location;
  game.update(dt, { target, heading });
  const location = game.players[0].location;
  const events = game.events.splice(0);
  const remaining = Math.ceil(game.timeRemaining);
  if (remaining !== second) {
    $('clock').textContent = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
    $('clock').classList.toggle('urgent', remaining <= 10);
    if (remaining >= 1 && remaining <= 10) sound.play('tick');
    second = remaining;
  }
  if (revision !== game.revision) refreshScores();
  if (!game.finished && !events.some(event => event.type === 'snip' && event.id === 0)
    && Math.hypot(location.x - before.x, location.y - before.y) > 0.001 && game.elapsed - lastStep >= 0.12) {
    sound.play('move');
    lastStep = game.elapsed;
  }
  board.draw(game, leader);
  for (const event of events) {
    if (event.type === 'finished') {
      if (event.timeout) sound.play('time');
      finish(event.timeout);
    } else if (event.id === 0 && event.type === 'capture' && event.amount > 0) {
      $('status').textContent = event.amount + ' little patches claimed!';
      sound.play('capture'); vibrate('capture');
    } else if (event.id === 0 && event.type === 'snip') {
      $('status').textContent = 'Trail snipped! You’re safe back at home.';
      sound.play('snip'); vibrate('snip');
    }
  }
}

const sound = {
  unlock() {
    if (!prefs.sound) return;
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) return;
    try {
      this.context ??= new Context();
      if (this.context.state !== 'running') this.context.resume().catch(() => {});
    } catch { /* Audio is optional. */ }
  },
  play(effect) {
    if (!prefs.sound || this.context?.state !== 'running') return;
    const patterns = {
      move: [[160, 0, 0.036, 0.022]], tick: [[880, 0, 0.09, 0.09]],
      snip: [[1000, 0, 0.15, 0.12, 360]],
      capture: [[523,0,0.22],[659,0.075,0.22],[784,0.15,0.22],[1047,0.225,0.3]],
      time: [[659,0,0.35],[523,0.14,0.4],[392,0.28,0.5]],
    };
    const context = this.context;
    for (const [frequency, delay, duration, volume = 0.1, end] of patterns[effect]) {
      const start = context.currentTime + delay;
      const tone = context.createOscillator(), gain = context.createGain();
      tone.type = effect === 'snip' ? 'triangle' : 'sine';
      tone.frequency.setValueAtTime(frequency, start);
      if (end) tone.frequency.exponentialRampToValueAtTime(end, start + duration);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      tone.connect(gain).connect(context.destination);
      tone.start(start); tone.stop(start + duration);
    }
  },
};

$('board').addEventListener('pointerdown', event => {
  if (!game || boardPointer != null || stickPointer != null) return;
  sound.unlock();
  boardPointer = event.pointerId;
  $('board').setPointerCapture(event.pointerId);
  target = board.location(event.clientX, event.clientY);
});
$('board').addEventListener('pointermove', event => {
  if (event.pointerId === boardPointer) target = board.location(event.clientX, event.clientY);
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  $('board').addEventListener(type, event => {
    if (event.pointerId === boardPointer) boardPointer = target = null;
  });
}
function moveStick(event) {
  const box = $('joystick').getBoundingClientRect();
  const x = event.clientX - (box.left + box.width / 2);
  const y = event.clientY - (box.top + box.height / 2);
  const length = Math.hypot(x, y), cap = Math.min(1, box.width * 0.29 / Math.max(1, length));
  stickHeading = length >= 7 ? { x, y: -y } : null;
  $('knob').style.transform = 'translate(' + x * cap + 'px,' + y * cap + 'px)';
}
$('joystick').addEventListener('pointerdown', event => {
  if (stickPointer != null) return;
  sound.unlock();
  target = boardPointer = null;
  stickPointer = event.pointerId;
  $('joystick').setPointerCapture(event.pointerId);
  moveStick(event);
});
$('joystick').addEventListener('pointermove', event => {
  if (event.pointerId === stickPointer) moveStick(event);
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  $('joystick').addEventListener(type, event => {
    if (event.pointerId === stickPointer) {
      stickPointer = stickHeading = null;
      $('knob').style.transform = '';
    }
  });
}
addEventListener('keydown', event => {
  if (!game || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape') openDialog('paused');
  if (!directionKeys.has(event.key)) return;
  event.preventDefault();
  keys.add(event.key);
});
addEventListener('keyup', event => keys.delete(event.key));
function pauseIfPlaying() {
  if (game && !game.finished && !document.querySelector('dialog[open]')) openDialog('paused');
  clearInput();
  lastFrame = 0;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseIfPlaying(); });
addEventListener('blur', clearInput);
$('play').onclick = () => start();
$('pause').onclick = () => openDialog('paused');
$('resume').onclick = () => { sound.unlock(); $('paused').close(); };
$('restart').onclick = () => start(game.level, game.seed);
$('next').onclick = () => start(game.level + 1);
for (const button of document.querySelectorAll('[data-menu]')) button.onclick = returnToMenu;
for (const button of document.querySelectorAll('[data-help]')) button.onclick = () => openDialog('help');
$('closeHelp').onclick = () => $('help').close();
$('results').addEventListener('cancel', event => event.preventDefault());

function renderOptions() {
  $('sound').checked = prefs.sound;
  $('haptics').checked = prefs.haptics;
  $('joystick').hidden = !prefs.joystick;
  $('toggleStick').textContent = prefs.joystick ? 'Hide joystick' : 'Show joystick';
}
$('toggleStick').onclick = () => { clearInput(); prefs.joystick = !prefs.joystick; persist(); renderOptions(); };
$('sound').onchange = () => { prefs.sound = $('sound').checked; persist(); send('setting', { key: 'sound', value: prefs.sound }); if (prefs.sound) sound.unlock(); };
$('haptics').onchange = () => { prefs.haptics = $('haptics').checked; persist(); send('setting', { key: 'haptics', value: prefs.haptics }); };

if (native) {
  $('create').textContent = 'Create your own character';
  $('hapticRow').hidden = false;
}
$('create').onclick = () => native ? send('create') : $('image').click();
$('image').onchange = async () => {
  const file = $('image').files[0];
  $('image').value = '';
  if (!file) return;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const scale = Math.min(56 / bitmap.width, 56 / bitmap.height);
      const w = bitmap.width * scale, h = bitmap.height * scale;
      ctx.drawImage(bitmap, (64 - w) / 2, (64 - h) / 2, w, h);
      const pixels = ctx.getImageData(0, 0, 64, 64);
      const colors = new Map();
      const data = pixels.data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) { data[i + 3] = 0; continue; }
        for (let channel = 0; channel < 3; channel++) data[i + channel] = Math.round(data[i + channel] / 17) * 17;
        data[i + 3] = 255;
        const hex = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
        colors.set(hex, (colors.get(hex) ?? 0) + 1);
      }
      if (!colors.size) throw new Error('Empty image');
      const weight = ([hex, count]) => {
        const values = [hex >> 16, (hex >> 8) & 255, hex & 255];
        const max = Math.max(...values), min = Math.min(...values);
        return count * (0.18 + (max - min) / Math.max(1, max)) * (max > 50 && max < 245 ? 1 : 0.15);
      };
      const [accent] = [...colors].sort((a, b) => weight(b) - weight(a))[0];
      const values = [accent >> 16, (accent >> 8) & 255, accent & 255];
      const maximum = Math.max(...values);
      const suggested = maximum > 0 ? values.map(channel => Math.round(channel * Math.max(0.65, Math.min(0.88, maximum / 255)) * 255 / maximum)) : [110, 110, 110];
      ctx.putImageData(pixels, 0, 0);
      draft = { pngData: canvas.toDataURL('image/png').split(',')[1] };
      $('importPreview').src = 'data:image/png;base64,' + draft.pngData;
      $('characterName').value = file.name.replace(/\.[^.]+$/, '').slice(0,30);
      $('characterColor').value = '#' + suggested.map(channel => channel.toString(16).padStart(2,'0')).join('');
      $('importPreview').style.backgroundColor = $('characterColor').value;
      openDialog('character');
    } finally { bitmap.close(); }
  } catch { notice('That image couldn’t be opened. Try a PNG or JPEG.'); }
};
$('characterColor').oninput = () => { $('importPreview').style.backgroundColor = $('characterColor').value; };
$('cancelCharacter').onclick = () => $('character').close();
$('useCharacter').onclick = () => {
  const name = $('characterName').value.trim();
  if (!name) { $('characterName').focus(); return; }
  prefs.character = { ...draft, name, territoryHex: parseInt($('characterColor').value.slice(1), 16) };
  select('custom');
  $('character').close();
};

globalThis.seedlingsNative = {
  initialize(state) {
    prefs.character = state.character ?? null;
    prefs.sound = state.sound;
    prefs.haptics = state.haptics;
    prefs.best = Math.max(prefs.best, state.best);
    if (state.selected && prefs.character) prefs.selected = 'custom';
    else if (prefs.selected === 'custom') prefs.selected = 0;
    renderOptions(); renderPicker();
    if (!state.canCreate) {
      $('create').disabled = true;
      $('create').textContent = 'Character creation requires iPadOS 18.2';
    }
  },
  character(character) {
    prefs.character = character;
    select('custom');
    $('create').textContent = 'Customize your character';
  },
  pause: pauseIfPlaying,
};

renderOptions();
renderPicker();
send('ready');
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
