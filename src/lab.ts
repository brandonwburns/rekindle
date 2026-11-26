import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Game } from './game';
import { SpiritModel } from './player/model';
import { buildWisp, buildStoat, buildTraveler, buildFrostSprite } from './characters/concepts';
import { heightAt, LAYOUT } from './world/terrain';

/**
 * Character lineup: the candidate spirits standing together in the lit clearing,
 * to orbit around and compare. Uses the real game world for lighting and mood.
 */
const container = document.getElementById('game')!;
const game = new Game(container);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = game as any;

game.player.spawn(20, -18, 0);
game.player.model.root.visible = false;
for (const o of game.player.model.worldObjects) o.visible = false;
g.kindle(game.lanterns[0]);
g.slowMoT = Infinity;
g.fade = 0;
g.fadeTarget = 0;

const L = LAYOUT.lanterns[0];
const toC = new THREE.Vector2(-L.x, -L.y).normalize();
const side = new THREE.Vector2(toC.y, -toC.x);
// stand them a little in front of the lit lantern and off to one side, so it glows between them
const mid = new THREE.Vector2(L.x + toC.x * 3.4 - side.x * 1.6, L.y + toC.y * 3.4 - side.y * 1.6);
const yaw = Math.atan2(toC.x, toC.y);

function currentSpirit() {
  const m = new SpiritModel();
  const holder = new THREE.Group();
  return { m, holder };
}

const entries: { name: string; note: string; build: () => THREE.Object3D | 'current'; float?: number }[] = [
  { name: 'A · Hooded spirit', note: 'the current one', build: () => 'current' },
  { name: 'B · Wisp', note: 'a little ghost of light', build: buildWisp, float: 0.06 },
  { name: 'C · Stoat', note: 'a winter stoat in a scarf', build: buildStoat },
  { name: 'D · Little traveler', note: 'a cloaked wanderer', build: buildTraveler },
  { name: 'E · Frost sprite', note: 'a living lump of snow', build: buildFrostSprite },
];

const labels: { el: HTMLElement; pos: THREE.Vector3 }[] = [];
const labelRoot = document.getElementById('labels')!;
entries.forEach((e, i) => {
  const off = (i - (entries.length - 1) / 2) * 1.15;
  const x = mid.x + side.x * off;
  const z = mid.y + side.y * off;
  const ground = heightAt(x, z);
  g.trail.stamp(x, z, 0.55, 0.55, 0, 0.55, 0.9);
  const built = e.build();
  if (built === 'current') {
    const { m } = currentSpirit();
    m.root.position.set(x, ground - 0.12, z);
    m.root.rotation.y = yaw;
    for (let k = 0; k < 90; k++) {
      m.update(1 / 30, k / 30, {
        speed: 0, forwardAccel: 0, turnRate: 0, grounded: true, sliding: false, charging: false,
        charge: 0, stepPhase: 0, warmth: 1, vy: 0,
      });
    }
    game.scene.add(m.root, ...m.worldObjects);
  } else {
    built.position.set(x, ground - 0.12 + (e.float ?? 0), z);
    built.rotation.y = yaw;
    game.scene.add(built);
  }
  const el = document.createElement('div');
  el.className = 'label';
  el.innerHTML = `<strong>${e.name}</strong><span>${e.note}</span>`;
  labelRoot.appendChild(el);
  labels.push({ el, pos: new THREE.Vector3(x, ground + 1.2, z) });
});

const camera = game.cam.camera;
const controls = new OrbitControls(camera, game.renderer.domElement);
const target = new THREE.Vector3(mid.x, heightAt(mid.x, mid.y) + 0.45, mid.y);
controls.target.copy(target);
camera.position.set(target.x + toC.x * 3.9, target.y + 1.05, target.z + toC.y * 3.9);
controls.enableDamping = true;
controls.minDistance = 1.4;
controls.maxDistance = 10;
controls.maxPolarAngle = 1.5;
game.cam.update = () => {
  controls.update();
};
game.loop();

const v = new THREE.Vector3();
function placeLabels() {
  requestAnimationFrame(placeLabels);
  const w = container.clientWidth;
  const h = container.clientHeight;
  for (const l of labels) {
    v.copy(l.pos).project(camera);
    const behind = v.z > 1;
    l.el.style.display = behind ? 'none' : '';
    l.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
  }
}
placeLabels();
(window as unknown as { __lab: unknown }).__lab = { game, controls };
