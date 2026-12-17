import * as THREE from 'three';
import { WIDTH, HEIGHT, point } from './engine.js';

const paper = '#fcf8ed';
const palette = ['#ed8290', '#f3a64c', '#8598de', '#b5cf69'];
const outlines = ['#42805a', '#b66e29', '#495f9f', '#8d6544'];

export function fruitArt(index) {
  const image = document.createElement('canvas');
  image.width = image.height = 100;
  const ctx = image.getContext('2d');
  const oval = (x, y, rx, ry, color, outline) => {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 3; ctx.stroke(); }
  };
  oval(50, 80, 32, 8, '#213b2826');
  if (index === 0) {
    ctx.beginPath(); ctx.moveTo(17, 36); ctx.lineTo(83, 36);
    ctx.bezierCurveTo(81, 63, 65, 75, 50, 77);
    ctx.bezierCurveTo(35, 75, 19, 63, 17, 36);
    ctx.closePath(); ctx.fillStyle = palette[0]; ctx.fill();
    ctx.strokeStyle = outlines[0]; ctx.lineWidth = 7; ctx.stroke();
    for (const x of [30, 50, 70]) oval(x, 44, 1.7, 3.4, '#62363c');
  } else if (index === 1) {
    oval(50, 52, 31, 26, palette[1], outlines[1]);
    ctx.fillStyle = '#73533a'; ctx.fillRect(48, 20, 4, 10);
    ctx.beginPath(); ctx.moveTo(50, 26); ctx.quadraticCurveTo(56, 10, 75, 16);
    ctx.quadraticCurveTo(66, 30, 50, 26); ctx.fillStyle = '#527d47'; ctx.fill();
    for (const [x, y] of [[31,40],[43,32],[68,44],[62,65],[32,62]]) oval(x, y, 1.5, 1.5, '#b66e2988');
  } else if (index === 2) {
    oval(51, 34, 20, 20, '#96a6e2', outlines[2]);
    oval(36, 57, 22, 21, palette[2], outlines[2]);
    oval(65, 56, 22, 21, '#788bd2', outlines[2]);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5, r = i % 2 ? 4 : 9;
      ctx.lineTo(51 + Math.cos(angle) * r, 31 + Math.sin(angle) * r);
    }
    ctx.closePath(); ctx.fillStyle = '#465786'; ctx.fill();
    oval(29, 46, 4, 2, '#ffffff88'); oval(64, 46, 4, 2, '#ffffff88');
  } else {
    oval(50, 50, 25, 31, palette[3], outlines[3]);
    oval(50, 45, 7, 12, '#f0eac0');
    for (let i = 0; i < 14; i++) {
      const angle = i * Math.PI / 7;
      oval(50 + Math.cos(angle) * 17, 50 + Math.sin(angle) * 23, 1.3, 2.3, '#4c4532');
    }
  }
  for (const x of [41, 59]) oval(x, 54, 2.6, 3, '#29392a');
  for (const x of [36, 64]) oval(x, 60, 4, 2, '#e98489');
  ctx.beginPath(); ctx.moveTo(46, 61); ctx.quadraticCurveTo(50, 67, 54, 61);
  ctx.strokeStyle = '#29392a'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
  return image;
}

export class Board {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eaf0e5');
    this.camera = new THREE.OrthographicCamera(-64, 64, 48, -48, 0.1, 100);
    this.camera.position.set(63.5, 47.5, 20);
    this.canvas = canvas;
    this.layer = document.createElement('canvas');
    this.layer.width = WIDTH * 4;
    this.layer.height = HEIGHT * 4;
    this.context = this.layer.getContext('2d');
    this.terrain = new THREE.CanvasTexture(this.layer);
    this.terrain.colorSpace = THREE.SRGBColorSpace;
    this.terrain.magFilter = THREE.NearestFilter;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, HEIGHT), new THREE.MeshBasicMaterial({
      map: this.terrain, transparent: true, depthWrite: false,
    }));
    plane.position.set(63.5, 47.5, 0);
    this.scene.add(plane);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.fruitTextures = Array.from({ length: 4 }, (_, i) => this.texture(fruitArt(i)));
    this.crown = this.label('♛', '#cf982b');
    this.you = this.label('YOU', '#2b4935');
    this.revision = -1;
    this.resize();
  }

  texture(source, pixelated = false) {
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    if (pixelated) {
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
    }
    return texture;
  }

  label(text, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.font = text === 'YOU' ? 'bold 26px system-ui' : 'bold 58px serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 64, 35);
    return this.texture(canvas);
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h || (this.width === w && this.height === h)) return;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    const scale = Math.min(w / 128, h / 96);
    this.camera.left = -w / (2 * scale); this.camera.right = -this.camera.left;
    this.camera.top = h / (2 * scale); this.camera.bottom = -this.camera.top;
    this.camera.updateProjectionMatrix();
  }

  location(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: 63.5 + ((clientX - rect.left) / rect.width - 0.5) * this.camera.right * 2,
      y: 47.5 + (0.5 - (clientY - rect.top) / rect.height) * this.camera.top * 2,
    };
  }

  start(game, appearances, customImage) {
    for (const node of this.group.children) {
      node.material?.dispose();
      if (node.isMesh) node.geometry.dispose();
    }
    this.group.clear();
    this.customTexture?.dispose();
    this.customTexture = customImage ? this.texture(customImage, true) : null;
    this.appearances = appearances;
    this.revision = -1;
    const sprite = (texture, width, height, order) => {
      const node = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
      node.scale.set(width, height, 1);
      node.renderOrder = order; this.group.add(node); return node;
    };
    const seedTexture = this.makeSeedTexture();
    this.players = game.players.map(player => {
      const texture = (player.id === 0 && this.customTexture) || this.fruitTextures[player.fruit];
      const body = sprite(texture, 8, 8, 4);
      const material = new THREE.MeshBasicMaterial({ color: appearances[player.id].dark, side: THREE.DoubleSide });
      const trail = new THREE.Mesh(new THREE.BufferGeometry(), material);
      trail.renderOrder = 2; this.group.add(trail);
      const seeds = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
        map: seedTexture, color: appearances[player.id].dark, transparent: true,
        depthWrite: false, sizeAttenuation: false,
      }));
      seeds.renderOrder = 3; this.group.add(seeds);
      return { body, trail, seeds, revision: -1, seedCount: -1 };
    });
    this.leaderLabel = sprite(this.crown, 10, 5, 5);
    this.playerLabel = sprite(this.you, 8, 4, 5);
  }

  makeSeedTexture() {
    if (this.seedTexture) return this.seedTexture;
    const image = document.createElement('canvas');
    image.width = image.height = 32;
    const ctx = image.getContext('2d');
    ctx.beginPath(); ctx.ellipse(16, 16, 7, 13, 0.45, 0, Math.PI * 2);
    ctx.fillStyle = 'white'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#e0e0e0'; ctx.stroke();
    return this.seedTexture = this.texture(image);
  }

  draw(game, leader) {
    this.resize();
    if (game && this.players) {
      if (this.revision !== game.revision) {
        this.paintLand(game);
        this.revision = game.revision;
      }
      for (const player of game.players) {
        const { x, y } = player.location;
        const visual = this.players[player.id];
        visual.body.position.set(x, y, 3);
        visual.body.material.opacity = player.protection > 0 ? 0.66 + 0.18 * Math.sin(game.elapsed * 18) : 1;
        if (visual.revision !== player.traceRevision) {
          this.paintTrail(visual.trail, player.trace);
          visual.revision = player.traceRevision;
        }
        if (visual.seedCount !== player.trail.length) {
          const seeds = player.trail.filter((_, index) => index % 8 === 0).flatMap(id => {
            const { x, y } = point(id);
            return [x, y, 2];
          });
          visual.seeds.geometry.dispose();
          visual.seeds.geometry = new THREE.BufferGeometry();
          visual.seeds.geometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds, 3));
          visual.seedCount = player.trail.length;
        }
        visual.seeds.material.size = Math.max(4, this.height / (this.camera.top * 2) * 1.45);
        if (player.id === leader) this.leaderLabel.position.set(x, y + 4.5, 4);
        if (player.id === 0) this.playerLabel.position.set(x, y - 4.4, 4);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  paintLand(game) {
    const ctx = this.context;
    ctx.clearRect(0, 0, this.layer.width, this.layer.height);
    for (const [offset, paint] of [[2, () => '#b5c7ad'], [0, id => this.appearances[game.owners.get(id)]?.color ?? paper]]) {
      for (const id of game.land) {
        const { x, y } = point(id);
        ctx.fillStyle = paint(id);
        ctx.fillRect(x * 4, (HEIGHT - 1 - y) * 4 + offset, 4, 4);
      }
    }
    for (const id of game.land) {
      const { x, y } = point(id), owner = game.owners.get(id);
      if (x % (owner === undefined ? 8 : 4) || y % (owner === undefined ? 8 : 4)) continue;
      ctx.globalAlpha = owner === undefined ? 0.3 : 0.42;
      ctx.fillStyle = this.appearances[owner]?.dark ?? '#a49f87';
      ctx.beginPath();
      ctx.ellipse(x * 4 + 2, (HEIGHT - 1 - y) * 4 + 2, 0.9, owner === undefined ? 0.9 : 1.65, (x + y) % 3 - 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.terrain.needsUpdate = true;
  }

  paintTrail(mesh, path) {
    const vertices = [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const size = Math.hypot(b.x - a.x, b.y - a.y);
      if (size < 1e-5) continue;
      const nx = -(b.y - a.y) / size * 0.45, ny = (b.x - a.x) / size * 0.45;
      vertices.push(a.x + nx, a.y + ny, 1, a.x - nx, a.y - ny, 1, b.x + nx, b.y + ny, 1,
        b.x + nx, b.y + ny, 1, a.x - nx, a.y - ny, 1, b.x - nx, b.y - ny, 1);
    }
    mesh.geometry.dispose();
    mesh.geometry = new THREE.BufferGeometry();
    mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    mesh.visible = vertices.length > 0;
  }
}
