import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Game } from './game';
import { buildWanderer, buildLichenKeeper, buildEmberShade, buildWinterMoth, type Concept } from './characters/concepts2';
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

// Round two: wistful and mysterious rather than cute. (Round one lives in concepts.ts.)
const entries: { name: string; note: string; build: () => Concept }[] = [
  { name: 'A · The wanderer', note: 'a lone traveler, face lost in its hood', build: buildWanderer },
  { name: 'B · The lichen keeper', note: 'an old forest spirit crowned with twigs', build: buildLichenKeeper },
  { name: 'C · The ember shade', note: 'the last ember of a fire, wrapped in ash', build: buildEmberShade },
  { name: 'D · The winter moth', note: 'drawn to the light it carries', build: buildWinterMoth },
];

const labels: { el: HTMLElement; pos: THREE.Vector3 }[] = [];
const concepts: Concept[] = [];
const labelRoot = document.getElementById('labels')!;
entries.forEach((e, i) => {
  const off = (i - (entries.length - 1) / 2) * 1.3;
  const x = mid.x + side.x * off;
  const z = mid.y + side.y * off;
  const ground = heightAt(x, z);
  g.trail.stamp(x, z, 0.6, 0.6, 0, 0.55, 0.9);
  const c = e.build();
  c.group.position.set(x, ground - 0.12, z);
  c.group.rotation.y = yaw;
  game.scene.add(c.group);
  concepts.push(c);
  const el = document.createElement('div');
  el.className = 'label';
  el.innerHTML = `<strong>${e.name}</strong><span>${e.note}</span>`;
  labelRoot.appendChild(el);
  labels.push({ el, pos: new THREE.Vector3(x, ground + 1.55, z) });
});

const camera = game.cam.camera;
const controls = new OrbitControls(camera, game.renderer.domElement);
const target = new THREE.Vector3(mid.x, heightAt(mid.x, mid.y) + 0.6, mid.y);
controls.target.copy(target);
camera.position.set(target.x + toC.x * 3.5, target.y + 0.55, target.z + toC.y * 3.5);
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
  const t = performance.now() / 1000;
  for (const c of concepts) c.update?.(t);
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
(window as unknown as { __lab: unknown }).__lab = { game, controls, concepts };
