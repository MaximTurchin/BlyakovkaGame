import * as THREE from 'three';
import { WORLD, CREATURES } from './config.js';

// Живность двора: слизни и кот.
// Слизни просто блуждают по двору и никак не реагируют на Светланикуса,
// NPC и кота (в поиск цели Bonk они не попадают). Кота можно погладить
// (patCat): после headpat он поднимает хвост на несколько секунд и
// продолжает блуждать.
//
// Блуждание у всех общее: пауза, затем шаг к случайной свободной точке
// двора в дистанции wanderDist; лицо направлено вдоль +Z. Если существо
// упёрлось в стену и перестало двигаться, оно меняет направление (берёт
// новую точку) и не застревает, упершись мордой в препятствие.

// Пауза перед следующей прогулкой
function randomPause() {
  const { min, max } = CREATURES.wanderPause;
  return min + Math.random() * (max - min);
}

// Случайная свободная точка двора в дистанции wanderDist от существа
function pickWanderPoint(pos, colliders) {
  const { min, max } = CREATURES.wanderDist;
  const a = WORLD.spawnArea;
  for (let i = 0; i < 12; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = min + Math.random() * (max - min);
    const x = THREE.MathUtils.clamp(pos.x + Math.cos(ang) * dist, a.minX, a.maxX);
    const z = THREE.MathUtils.clamp(pos.z + Math.sin(ang) * dist, a.minZ, a.maxZ);
    if (colliders.isFree(x, z, 0.4)) return [x, z];
  }
  return [null, null];
}

// Один шаг блуждания; true — существо сейчас в пути
function wander(c, dt, colliders, speed) {
  const g = c.group;
  if (!c.wander) {
    c.wanderT += dt;
    if (c.wanderT < c.wanderPause) return false;
    const [x, z] = pickWanderPoint(g.position, colliders);
    if (x === null) {
      c.wanderT = c.wanderPause - 0.5; // не нашлось — попробовать скоро
      return false;
    }
    c.wander = { x, z };
    c.wanderT = 0;
    return false;
  }
  const dx = c.wander.x - g.position.x;
  const dz = c.wander.z - g.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.25) {
    c.wander = null;
    c.wanderT = 0;
    c.wanderPause = randomPause();
    return false;
  }
  const step = Math.min(speed * dt, d);
  const px = g.position.x;
  const pz = g.position.z;
  g.position.x += (dx / d) * step;
  g.position.z += (dz / d) * step;
  const [rx, rz] = colliders.resolve(g.position.x, g.position.z, c.radius);
  g.position.x = rx;
  g.position.z = rz;
  g.rotation.y = Math.atan2(dx, dz);
  c.walkPhase += dt * 8;

  // Уперлось в стену: если существо давит на препятствие и не двигается —
  // меняем направление, берём новую случайную точку, чтобы не топтаться
  // у стены (даже не дойдя до прежней цели)
  const moved = Math.hypot(g.position.x - px, g.position.z - pz);
  if (moved < step * 0.3) {
    c.stuckT += dt;
    if (c.stuckT >= 0.4) {
      c.stuckT = 0;
      const [nx, nz] = pickWanderPoint(g.position, colliders);
      if (nx !== null) c.wander = { x: nx, z: nz }; // новой точки нет — повторим на следующем кадре
    }
  } else {
    c.stuckT = 0;
  }
  return true;
}

// ---------------- Слизень ----------------
// Полупрозрачный купол-капля с глазками; в покое мягко «дышит»,
// в пути подпрыгивает и сжимается
function makeSlime(color) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.05 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), mat);
  body.scale.set(1.05, 0.78, 1.05);
  body.position.y = 0.3;
  body.castShadow = true;
  group.add(body);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), eyeMat);
    eye.position.set(0.14 * side, 0.36, 0.4);
    group.add(eye);
  }
  return { group, body };
}

function updateSlime(s, time, dt, colliders) {
  const moving = wander(s, dt, colliders, CREATURES.slimeSpeed);
  // «дыхание» в покое и дополнительное сжатие при подпрыгивании
  const squish = Math.sin(time * 2.6 + s.phase) * 0.05 + (moving ? Math.sin(s.walkPhase) * 0.08 : 0);
  s.body.scale.set(1.05 * (1 - squish * 0.6), 0.78 * (1 + squish), 1.05 * (1 - squish * 0.6));
  s.group.position.y = moving ? Math.abs(Math.sin(s.walkPhase)) * 0.12 : 0;
}

// ---------------- Кот ----------------
// Тело-капсула вдоль Z, голова с ушками, четыре лапы на pivot-ах и
// изогнутый хвост на pivot-е у основания: rotation.x поднимает/опускает его
function makeCat(color) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.4 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: 0xe8a0a8, roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 6, 12), mat);
  body.rotation.x = Math.PI / 2; // вдоль Z
  body.position.y = 0.26;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Group();
  head.position.set(0, 0.4, 0.26);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), mat);
  skull.castShadow = true;
  head.add(skull);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 8), mat);
    ear.position.set(0.08 * side, 0.13, -0.01);
    ear.rotation.z = -0.25 * side;
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), darkMat);
    eye.position.set(0.06 * side, 0.03, 0.12);
    head.add(eye);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), pinkMat);
  nose.position.set(0, -0.02, 0.14);
  head.add(nose);
  group.add(head);

  // Лапы: [лево-зад, лево-перед, право-зад, право-перед] — шаги в диагональных парах
  const legs = [];
  for (const side of [-1, 1]) {
    for (const fz of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.08 * side, 0.16, 0.13 * fz);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 8), mat);
      leg.position.y = -0.08;
      pivot.add(leg);
      group.add(pivot);
      legs.push(pivot);
    }
  }

  // Хвост: трубка по кривой Безье, pivot у основания на крупу
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.3, -0.24);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.1, -0.2),
    new THREE.Vector3(0, 0.3, -0.24)
  );
  const tail = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.032, 6), mat);
  tail.castShadow = true;
  tailPivot.add(tail);
  tailPivot.rotation.x = -0.7; // покой: хвост тянется назад
  group.add(tailPivot);

  return { group, head, legs, tailPivot };
}

function updateCat(c, time, dt, colliders) {
  const moving = wander(c, dt, colliders, CREATURES.cat.speed);

  // шаг лап: диагональные пары в противофазе
  const swing = moving ? Math.sin(c.walkPhase) * 0.35 : 0;
  c.legs[0].rotation.x = swing;
  c.legs[3].rotation.x = swing;
  c.legs[1].rotation.x = -swing;
  c.legs[2].rotation.x = -swing;

  // хвост: после headpat поднимается и держится, потом плавно опускается
  if (c.tailUpT > 0) c.tailUpT -= dt;
  const target = c.tailUpT > 0 ? 0.55 : -0.7;
  c.tailPivot.rotation.x += (target - c.tailPivot.rotation.x) * (1 - Math.exp(-6 * dt));
  const sway = moving ? Math.sin(c.walkPhase * 0.7) * 0.12 : Math.sin(time * 2 + c.phase) * 0.06;
  c.tailPivot.rotation.z = sway;

  // голова слегка покручивается
  c.head.rotation.y = Math.sin(time * 0.8 + c.phase) * 0.15;
}

// Кота погладили: хвост поднимается и стоит поднятым tailUpTime секунд
export function patCat(cat) {
  cat.tailUpT = CREATURES.cat.tailUpTime;
}

// ---------------- Спавн и обновление ----------------
export function spawnCreatures(scene, colliders, taken = []) {
  // taken — уже занятые точки спавна [[x, z], ...] (позиции NPC),
  // чтобы живность не появлялась поверх них
  const slimes = [];
  for (let i = 0; i < CREATURES.slimeCount; i++) {
    const { group, body } = makeSlime(CREATURES.slimeColors[i % CREATURES.slimeColors.length]);
    const [sx, sz] = colliders.findFreePoint(WORLD.spawnArea, CREATURES.slimeRadius, taken, 2);
    taken.push([sx, sz]);
    group.position.set(sx, 0, sz);
    group.rotation.y = Math.random() * Math.PI * 2;
    scene.add(group);
    slimes.push({
      group,
      body,
      radius: CREATURES.slimeRadius,
      wander: null,
      wanderT: 0,
      wanderPause: randomPause(),
      stuckT: 0,
      walkPhase: 0,
      phase: Math.random() * 6.28,
    });
  }

  const catParts = makeCat(CREATURES.cat.color);
  const [cx, cz] = colliders.findFreePoint(WORLD.spawnArea, CREATURES.cat.radius, taken, 2);
  taken.push([cx, cz]);
  catParts.group.position.set(cx, 0, cz);
  catParts.group.rotation.y = Math.random() * Math.PI * 2;
  scene.add(catParts.group);
  const cat = {
    kind: 'cat',
    pat: true, // кота можно гладить
    patHeadY: CREATURES.cat.patHeadY,
    headZOff: CREATURES.cat.headZOff,
    ...catParts,
    radius: CREATURES.cat.radius,
    wander: null,
    wanderT: 0,
    wanderPause: randomPause(),
    stuckT: 0,
    walkPhase: 0,
    phase: Math.random() * 6.28,
    tailUpT: 0,
  };

  return { slimes, cat };
}

export function updateCreatures(creatures, time, dt, colliders) {
  for (const s of creatures.slimes) updateSlime(s, time, dt, colliders);
  updateCat(creatures.cat, time, dt, colliders);
}