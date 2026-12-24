import * as THREE from 'three';
import { NPCS, NPC_BEHAVIOR, INTERACTION, WORLD } from './config.js';
import { createHumanoid, createNameSprite, lerpAngle } from './character.js';

const STAR_COUNT = 3;

// ---------------- Звёздочка для «вырубленного» NPC ----------------
function makeStarSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffe27a';
  ctx.strokeStyle = 'rgba(140, 100, 20, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const cx = 32;
  const cy = 32;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 26 : 11;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  );
  sprite.scale.setScalar(0.4);
  return sprite;
}

// ---------------- Реквизит для idle-анимаций ----------------
// Телефон в руке (экспортируется: телефон Светланикуса в меню использует тот же)
export function makePhone() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.17, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.3 })
  );
  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.13, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x9fd0ff, emissive: 0x335577, roughness: 0.2 })
  );
  screen.position.z = 0.012;
  g.add(body, screen);
  g.scale.setScalar(2); // крупнее, чтобы читался издалека
  g.visible = false;
  return g;
}

// Бутылка водки
function makeBottle() {
  const g = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3f6b3a,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 14), glassMat);
  body.position.y = -0.02;
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.055, 0.05, 14), glassMat);
  shoulder.position.y = 0.105;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10), glassMat);
  neck.position.y = 0.155;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10),
    new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.4 })
  );
  cap.position.y = 0.195;
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.057, 0.057, 0.07, 14),
    new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.7 })
  );
  label.position.y = -0.02;
  g.add(body, shoulder, neck, cap, label);
  g.scale.setScalar(1.5); // крупнее, чтобы читалась издалека
  g.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  g.visible = false;
  return g;
}

// Круглый робот-пылесос
function makeVacuum() {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.08, 24),
    new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.4 })
  );
  const bumper = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.025, 8, 28),
    new THREE.MeshStandardMaterial({ color: 0x555560, roughness: 0.5 })
  );
  bumper.rotation.x = Math.PI / 2;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0x44444c, roughness: 0.35 })
  );
  dome.position.y = 0.05;
  dome.scale.y = 0.6;
  const light = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.02, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x51e06a, emissive: 0x1f8f35 })
  );
  light.position.set(0, 0.02, 0.28);
  g.add(disc, bumper, dome, light);
  g.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  g.visible = false;
  return g;
}

// Отвёртка
function makeScrewdriver() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.11, 0.045),
    new THREE.MeshStandardMaterial({ color: 0xe07b28, roughness: 0.5 })
  );
  handle.position.y = 0.02;
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.3, metalness: 0.8 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), metalMat);
  shaft.position.y = -0.11;
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.008), metalMat);
  tip.position.y = -0.2;
  g.add(handle, shaft, tip);
  g.scale.setScalar(2); // крупнее, чтобы читалась издалека
  g.visible = false;
  return g;
}

// ---------------- Спавн NPC ----------------
// У каждого есть состояние: idle (стоит или блуждает) / pat (стоит на месте
// после headpat, не крутится) / knocked (сидит со звёздочками) / getup
// (встаёт). В покое NPC смотрит на игрока, отходит при приближении,
// периодически бродит к случайным точкам двора (~20% времени в пути) и
// играет свою idle-анимацию с реквизитом (prop.type из config); во время
// блуждания анимация реквизита продолжается. Перед препятствием NPC объезжает
// его (см. avoidDirection); выход из дома и вход в него — через дверь
// (см. doorWaypoint). После Bonk или headpat NPC некоторое время
// неуязвим и убегает в случайную точку другого квадранта двора (двухступенчатый
// выбор — см. pickFleeTarget).
// Позиция — случайная свободная точка двора (вне строений, деревьев и машин).
export function spawnNPCs(scene, colliders) {
  const taken = []; // уже занятые точки спавна, чтобы NPC не толкались
  return NPCS.map((cfg, index) => {
    const { group, parts } = createHumanoid({
      bodyColor: cfg.color,
      outfit: cfg.outfit ?? null,
      belly: !!cfg.belly,
      pockets: !!cfg.pockets,
      blushFace: !!cfg.blushFace,
    });
    const [sx, sz] = colliders.findFreePoint(WORLD.spawnArea, NPC_BEHAVIOR.radius, taken, 3.5);
    taken.push([sx, sz]);
    group.position.set(sx, 0, sz);
    group.rotation.y = Math.random() * Math.PI * 2; // случайный разворот
    group.add(createNameSprite(cfg.name));

    // Звёздочки над головой — скрыты до Bonk
    const stars = new THREE.Group();
    stars.position.y = 2.7;
    stars.visible = false;
    for (let i = 0; i < STAR_COUNT; i++) {
      const star = makeStarSprite();
      const a = (i / STAR_COUNT) * Math.PI * 2;
      star.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
      stars.add(star);
    }
    group.add(stars);

    // Реквизит привязан к рукам / карманам
    const prop = { type: cfg.prop ?? null, phase: 'wait', phaseT: 1.2 + index * 0.9, count: 0 };
    switch (prop.type) {
      case 'phone': {
        prop.phone = makePhone();
        prop.phone.position.set(0, -0.62, 0.08);
        parts.arms[1].add(prop.phone);
        break;
      }
      case 'bottle': {
        prop.bottle = makeBottle();
        prop.bottle.position.set(0, -0.62, 0.06);
        parts.arms[1].add(prop.bottle);
        break;
      }
      case 'vacuum': {
        prop.vacuum = makeVacuum();
        prop.vacuum.position.set(0, -0.6, 0.14);
        parts.arms[0].add(prop.vacuum);
        prop.screwdriver = makeScrewdriver();
        prop.screwdriver.position.set(0, -0.6, 0.05);
        parts.arms[1].add(prop.screwdriver);
        break;
      }
      case 'pockets': {
        prop.pockets = parts.pockets;
        break;
      }
      case 'gym':
      default:
        break;
    }

    scene.add(group);

    return {
      group,
      parts,
      stars,
      prop,
      pat: !!cfg.pat, // Максу — headpat, остальным — бита
      patHeadY: 2.5, // высота ладони гладящей руки над головой
      headZOff: 0, // голова у людей посередине тела — смещения нет
      phase: index * 1.37, // разный сдвиг фаз, чтобы не синхронно
      state: 'idle',
      stateT: 0,
      reactT: 0, // реакция на headpat
      blushT: 0, // сколько секунд ещё держится «смущённое» лицо
      fleeT: 0, // секунд неуязвимости после оглушения (пока убегает)
      fleeTarget: null, // [x, z] цель побега — другой конец двора
      fleeStuckT: 0, // секунд «бега на месте» (застрял на препятствии)
      fleeRetries: 0, // сколько раз уже выбирали новую цель побега
      scared: false, // игрок слишком близко → отход и прятанье реквизита
      walkPhase: 0, // фаза шагов при отходе и блуждании
      wander: null, // { x, z } — цель блуждания; null — стоит на месте
      wanderT: 0, // время в текущем положении (до решения блуждать)
      wanderStuckT: 0, // секунд «шагов на месте» при блуждании
      wanderPause: randomWanderPause(), // пауза перед следующей прогулкой
    };
  });
}

// NPC получил по голове битой: садится на пол, звёздочки закружили
export function knockNPC(npc) {
  if (npc.state !== 'idle') return;
  hideProp(npc);
  npc.scared = false;
  // «смущённое» лицо гасим: у севшего NPC оно не нужно
  npc.blushT = 0;
  updateBlushFace(npc);
  npc.state = 'knocked';
  npc.stateT = 0;
  npc.stars.visible = true;
  // побег от прошлого оглушения отменяется — NPC на земле
  npc.fleeT = 0;
  npc.fleeTarget = null;
}

// Макса погладили: «станется» на столько же, сколько длится оглушение от
// биты (knockedDuration): не блуждает, не отходит и стоит на месте в том же
// направлении (не крутится за игроком); радостно подпрыгивает (reactT), а
// если есть «смущённое» лицо — на всё время «стояния» появляются глаза-
// стрелочки > < и румянец.
// После «стояния» — убегает в случайную точку другого квадранта двора и
// становится неуязвим к Bonk/headpat.
export function patNPC(npc) {
  npc.reactT = 0.9;
  if (npc.parts.blushFace) npc.blushT = INTERACTION.knockedDuration;
  npc.wander = null; // стоять на месте: цель блуждания отменяется
  npc.walkPhase = 0;
  npc.state = 'pat';
  npc.stateT = 0;
}

export function updateNPCs(npcs, time, dt, playerPos, colliders) {
  for (const npc of npcs) {
    if (npc.state === 'idle') updateIdle(npc, time, dt, playerPos, colliders);
    else if (npc.state === 'pat') updatePatting(npc, time, dt, colliders);
    else updateDowned(npc, time, dt, colliders);
  }
}

// ---------------- Покой: взгляд на игрока, отход, блуждание, реквизит ----------------
function updateIdle(npc, time, dt, playerPos, colliders) {
  const g = npc.group;
  const dx = playerPos.x - g.position.x;
  const dz = playerPos.z - g.position.z;
  const dist = Math.hypot(dx, dz);

  if (npc.blushT > 0) npc.blushT -= dt; // «смущённое» лицо тает само
  updateBlushFace(npc); // переключение лица — до ветки испуга: headpat
  // всегда происходит вблизи (approachRadius), а испуганный NPC уходит
  // ранним возвратом, не доходя до updateIdlePose

  // После оглушения: побег + неуязвимость к Bonk/headpat
  if (npc.fleeT > 0 || npc.fleeTarget) {
    updateFlee(npc, dt, colliders);
    // если уже добежал до дальней точки, но неуязвимость ещё идёт —
    // стоя ждём окончания таймера
    if (!npc.fleeTarget) updateIdlePose(npc, time, dt);
    return;
  }

  // Испуг с гистерезисом: ближе approachRadius — пугаемся,
  // дальше resumeRadius — успокаиваемся
  const wasScared = npc.scared;
  if (dist < NPC_BEHAVIOR.approachRadius) npc.scared = true;
  else if (dist > NPC_BEHAVIOR.resumeRadius) npc.scared = false;
  if (npc.scared && !wasScared) {
    hideProp(npc);
    npc.wander = null; // цель блуждания сброшена — отход приоритетнее
  }
  if (!npc.scared && wasScared) {
    npc.prop.phase = 'wait';
    npc.prop.phaseT = 0;
  }

  if (npc.scared) {
    // Медленно отходим от игрока, продолжая на него смотреть
    const inv = 1 / Math.max(dist, 0.001);
    g.position.x -= dx * inv * NPC_BEHAVIOR.retreatSpeed * dt;
    g.position.z -= dz * inv * NPC_BEHAVIOR.retreatSpeed * dt;
    // Границы мира и коллизии: NPC не уходит за забор и не топорщится в препятствия
    g.position.x = THREE.MathUtils.clamp(g.position.x, WORLD.bounds.minX, WORLD.bounds.maxX);
    g.position.z = THREE.MathUtils.clamp(g.position.z, WORLD.bounds.minZ, WORLD.bounds.maxZ);
    const [rx, rz] = colliders.resolve(g.position.x, g.position.z, NPC_BEHAVIOR.radius);
    g.position.x = rx;
    g.position.z = rz;
    updateRetreatPose(npc, time, dt);
    return;
  }

  // Блуждание: раз в паузу NPC идёт к случайной свободной точке двора
  updateWander(npc, dt, colliders);

  // Плавно доворачиваемся: стоя — к игроку, в пути — по направлению шага
  // (лицо направлено вдоль +Z)
  let yawTarget = Math.atan2(dx, dz);
  if (npc.wander) {
    // направление шага с учётом обхода через дверь (см. doorWaypoint)
    const wp = doorWaypoint(g.position.x, g.position.z, npc.wander.x, npc.wander.z);
    const mx = (wp ? wp[0] : npc.wander.x) - g.position.x;
    const mz = (wp ? wp[1] : npc.wander.z) - g.position.z;
    if (mx * mx + mz * mz > 1e-4) yawTarget = Math.atan2(mx, mz);
  }
  g.rotation.y = lerpAngle(g.rotation.y, yawTarget, 1 - Math.exp(-NPC_BEHAVIOR.turnSpeed * dt));

  updateIdlePose(npc, time, dt);
}

// Случайная пауза перед следующей прогулкой (сек). Средняя пауза ~20 с при
// средней прогулке ~5 с даёт ~20% времени NPC в пути.
function randomWanderPause() {
  const { min, max } = NPC_BEHAVIOR.wanderPause;
  return min + Math.random() * (max - min);
}

// Случайная свободная точка двора в дистанции wanderDist от NPC.
// Возвращает [x, z] или null, если подходящих точек не нашлось.
function pickWanderTarget(npc, colliders) {
  const area = WORLD.spawnArea;
  const { min, max } = NPC_BEHAVIOR.wanderDist;
  const g = npc.group;
  for (let attempt = 0; attempt < 24; attempt++) {
    const a = Math.random() * Math.PI * 2;
    const d = min + Math.random() * (max - min);
    const x = g.position.x + Math.cos(a) * d;
    const z = g.position.z + Math.sin(a) * d;
    if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) continue;
    if (colliders.isFree(x, z, NPC_BEHAVIOR.radius)) return [x, z];
  }
  return null;
}

// Машина состояний блуждания: стоя (отсчёт паузы) → идём к цели → arrived.
// Ноги анимируются шагом в updateIdlePose; руки/голова продолжают idle-анимацию.
function updateWander(npc, dt, colliders) {
  const g = npc.group;

  if (!npc.wander) {
    npc.wanderT += dt;
    if (npc.wanderT >= npc.wanderPause) {
      npc.wanderT = 0;
      const target = pickWanderTarget(npc, colliders);
      if (target) npc.wander = { x: target[0], z: target[1] };
      else npc.wanderPause = randomWanderPause(); // точек нет — ждём дольше
    }
    return;
  }

  // если путь к цели пересекает дом — сначала к двери (см. doorWaypoint)
  const wp = doorWaypoint(g.position.x, g.position.z, npc.wander.x, npc.wander.z);
  const tx = wp ? wp[0] : npc.wander.x;
  const tz = wp ? wp[1] : npc.wander.z;
  const mx = tx - g.position.x;
  const mz = tz - g.position.z;
  const d = Math.hypot(mx, mz);
  if (!wp && d < 0.35) {
    // Прибыли: отдыхаем до следующей прогулки
    npc.wander = null;
    npc.wanderPause = randomWanderPause();
    npc.walkPhase = 0;
    return;
  }

  const step = Math.min(d, NPC_BEHAVIOR.wanderSpeed * dt);
  const px = g.position.x;
  const pz = g.position.z;
  // Лёгкий обход препятствий: если прямо впереди стена — идём вбок от неё
  const [wx, wz] = avoidDirection(g.position.x, g.position.z, mx / d, mz / d, colliders, NPC_BEHAVIOR.radius);
  g.position.x += wx * step;
  g.position.z += wz * step;
  // Границы мира и коллизии: как при отходе
  g.position.x = THREE.MathUtils.clamp(g.position.x, WORLD.bounds.minX, WORLD.bounds.maxX);
  g.position.z = THREE.MathUtils.clamp(g.position.z, WORLD.bounds.minZ, WORLD.bounds.maxZ);
  const [rx, rz] = colliders.resolve(g.position.x, g.position.z, NPC_BEHAVIOR.radius);
  g.position.x = rx;
  g.position.z = rz;

  // «Шаги на месте»: препятствие на пути — секунду толкаемся и сдаёмся,
  // чтобы не застревать навек (иначе цель блуждания недостижима)
  const moved = Math.hypot(g.position.x - px, g.position.z - pz);
  if (moved < step * 0.3) {
    npc.wanderStuckT += dt;
    if (npc.wanderStuckT >= 1) {
      npc.wander = null;
      npc.wanderStuckT = 0;
      npc.walkPhase = 0;
      npc.wanderPause = randomWanderPause();
      return;
    }
  } else {
    npc.wanderStuckT = 0;
  }

  npc.walkPhase += dt * 6;
}

// ---------------- Побег после оглушения ----------------
// После подъёма с биты или «стояния» после headpat NPC становится
// неуязвим к Bonk/headpat на INTERACTION.invulnAfter секунд (fleeT) и
// убегает в случайную точку другого квадранта двора (fleeTarget — двух-
// ступенчатый выбор, см. pickFleeTarget). Если путь к цели пересекает
// дом, NPC бежит через дверь (см. doorWaypoint). Бег продолжается до
// прибытия; неуязвимость истекает по своему таймеру — если NPC успел
// добежать, он уже снова цель.

// Лёгкий обход препятствий: если точка перед NPC по направлению шага
// (взгляд вперёд на look) занята, пробуем направления вбок (до ~85°).
// Так NPC обходят стены дома, деревья и прочие препятствия, а не упираются
// в них мордой. Если свободно ничего — идём прямо (resolve вытолкнет).
function avoidDirection(x, z, dx, dz, colliders, r) {
  const look = r + 0.5; // дистанция «взгляда» вперёд
  if (colliders.isFree(x + dx * look, z + dz * look, r)) return [dx, dz];
  const base = Math.atan2(dx, dz);
  for (const a of [0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {
    const nx = Math.sin(base + a);
    const nz = Math.cos(base + a);
    if (colliders.isFree(x + nx * look, z + nz * look, r)) return [nx, nz];
  }
  return [dx, dz];
}

// Маршрут через дверь дома: у дома единственная входная дверь — в северной
// стене (центр doorX из WORLD.house). Если NPC внутри дома, а цель снаружи
// (или наоборот), прямой путь идёт сквозь стену — тогда сначала к двери:
// изнутри до точки перед дверью (doorIn), затем на крыльцо (doorOut);
// снаружи — в обратном порядке. Возвращает текущую точку маршрута или null,
// если обход не нужен (оба внутри или оба снаружи — внутри дом выпуклый,
// прямая между двумя точками внутри не пересекает стен).
function doorWaypoint(x, z, tx, tz) {
  const h = WORLD.house;
  const inHouse = (px, pz) => px > h.minX && px < h.maxX && pz > h.minZ && pz < h.maxZ;
  const me = inHouse(x, z);
  const them = inHouse(tx, tz);
  if (me === them) return null;
  const doorIn = [h.doorX, h.minZ + 1.2]; // внутри дома перед дверью
  const doorOut = [h.doorX, h.doorOutZ]; // крыльцо перед дверью
  const near = (p) => Math.hypot(x - p[0], z - p[1]) < 1.2;
  if (me) {
    // выходим из дома: уже на крыльце — цель доступна напрямую
    if (near(doorOut)) return null;
    return near(doorIn) ? doorOut : doorIn;
  }
  // входим в дом: сначала к крыльцу, затем в дверь. У самой стены (в коридоре
  // двери) — сразу к двери, иначе NPC метается между точками у порога
  const atDoor = Math.abs(x - h.doorX) < 1.5 && z >= h.minZ - 0.8;
  if (atDoor || near(doorOut)) return doorIn;
  return doorOut;
}

// Цель побега — двухступенчатая случайность:
//  1) двор делится на 4 квадранта (дом — часть двора). Квадрант, где стоит
//     NPC, исключается — выбирается один из трёх иных;
//  2) выбранный квадрант делится ещё на 4 части; одна из них и становится
//     конечной точкой: внутри неё ищется свободная точка (части под домом
//     отсеиваются isFree). Не нашлось в части — ищем в квадранте, крайний
//     случай — центр части.
function pickFleeTarget(npc, colliders) {
  const area = WORLD.yard;
  const r = NPC_BEHAVIOR.radius;
  const g = npc.group;

  // 1) квадрант текущей позиции NPC: 0 — СЗ, 1 — СВ, 2 — ЮЗ, 3 — ЮВ
  const midX = (area.minX + area.maxX) / 2;
  const midZ = (area.minZ + area.maxZ) / 2;
  const q = (g.position.x < midX ? 0 : 1) + (g.position.z < midZ ? 0 : 2);

  // 2) один из трёх иных квадрантов — границы выбранного
  const others = [0, 1, 2, 3].filter((i) => i !== q);
  const q2 = others[Math.floor(Math.random() * others.length)];
  const x0 = q2 % 2 === 0 ? area.minX : midX;
  const x1 = q2 % 2 === 0 ? midX : area.maxX;
  const z0 = q2 < 2 ? area.minZ : midZ;
  const z1 = q2 < 2 ? midZ : area.maxZ;

  // 3) одна из четырёх частей квадранта — её границы
  const s = Math.floor(Math.random() * 4);
  const sx0 = s % 2 === 0 ? x0 : (x0 + x1) / 2;
  const sx1 = s % 2 === 0 ? (x0 + x1) / 2 : x1;
  const sz0 = s < 2 ? z0 : (z0 + z1) / 2;
  const sz1 = s < 2 ? (z0 + z1) / 2 : z1;

  // 4) свободная точка внутри части; если не нашлось — по квадранту
  for (let attempt = 0; attempt < 30; attempt++) {
    const x = sx0 + Math.random() * (sx1 - sx0);
    const z = sz0 + Math.random() * (sz1 - sz0);
    if (colliders.isFree(x, z, r)) return [x, z];
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const x = x0 + Math.random() * (x1 - x0);
    const z = z0 + Math.random() * (z1 - z0);
    if (colliders.isFree(x, z, r)) return [x, z];
  }
  return [(sx0 + sx1) / 2, (sz0 + sz1) / 2];
}

// Запуск побега: таймер неуязвимости + цель
function startFlee(npc, colliders) {
  npc.fleeT = INTERACTION.invulnAfter;
  npc.fleeTarget = pickFleeTarget(npc, colliders);
  npc.fleeStuckT = 0;
  npc.fleeRetries = 0;
  npc.wander = null; // цель побега приоритетнее блуждания
  npc.scared = false;
  hideProp(npc); // реквизит убирается на время бега
}

// Сколько раз NPC может сменить цель побега, застряв на препятствии;
// после этого — останавливается и переждёт неуязвимость на месте
const FLEE_MAX_RETRIES = 2;

function updateFlee(npc, dt, colliders) {
  const g = npc.group;
  if (npc.fleeT > 0) npc.fleeT = Math.max(0, npc.fleeT - dt);

  const t = npc.fleeTarget;
  if (!t) return; // добежали до дальней точки — ждём конец неуязвимости

  const px = g.position.x;
  const pz = g.position.z;
  // если путь к цели пересекает дом — сначала к двери (см. doorWaypoint)
  const wp = doorWaypoint(px, pz, t[0], t[1]);
  const mx = (wp ? wp[0] : t[0]) - px;
  const mz = (wp ? wp[1] : t[1]) - pz;
  const d = Math.hypot(mx, mz);
  if (!wp && d < 0.4) {
    // добежали до цели (и обход через дверь уже пройден)
    npc.fleeTarget = null;
    npc.walkPhase = 0;
    return;
  }

  const step = Math.min(d, NPC_BEHAVIOR.fleeSpeed * dt);
  // Лёгкий обход препятствий: если впереди стена дома — сворачиваем вбок
  const [fx, fz] = avoidDirection(g.position.x, g.position.z, mx / d, mz / d, colliders, NPC_BEHAVIOR.radius);
  g.position.x += fx * step;
  g.position.z += fz * step;
  // Границы мира и коллизии: как при отходе
  g.position.x = THREE.MathUtils.clamp(g.position.x, WORLD.bounds.minX, WORLD.bounds.maxX);
  g.position.z = THREE.MathUtils.clamp(g.position.z, WORLD.bounds.minZ, WORLD.bounds.maxZ);
  const [rx, rz] = colliders.resolve(g.position.x, g.position.z, NPC_BEHAVIOR.radius);
  g.position.x = rx;
  g.position.z = rz;

  // «Бег на месте»: если препятствие на пути и смещение почти нулевое —
  // выбираем новую цель; вторая неудача — сдаёмся и ждём конец
  // неуязвимости, стоя на месте
  const moved = Math.hypot(g.position.x - px, g.position.z - pz);
  npc.fleeStuckT = moved < step * 0.3 ? npc.fleeStuckT + dt : 0;
  if (npc.fleeStuckT >= 0.5) {
    npc.fleeStuckT = 0;
    if (npc.fleeRetries < FLEE_MAX_RETRIES) {
      npc.fleeRetries++;
      npc.fleeTarget = pickFleeTarget(npc, colliders);
    } else {
      npc.fleeTarget = null;
      npc.walkPhase = 0;
    }
    return;
  }

  npc.walkPhase += dt * 9; // быстрый шаг
  // разворачиваемся в направление бега (с учётом обхода препятствия)
  g.rotation.y = lerpAngle(g.rotation.y, Math.atan2(fx, fz), 1 - Math.exp(-10 * dt));
  updateFleePose(npc);
}

// Поза бега: быстрый шаг ногами, покачивание рук, корпус вперёд
function updateFleePose(npc) {
  const { arms, legs, head, torso } = npc.parts;
  const swing = Math.sin(npc.walkPhase) * 0.6;
  legs[0].rotation.x = swing;
  legs[1].rotation.x = -swing;
  arms[0].rotation.x = -swing * 0.7;
  arms[1].rotation.x = swing * 0.7;
  torso.rotation.x = 0.15;
  torso.rotation.y = 0;
  head.rotation.x = 0;
  head.rotation.y = 0;
  npc.group.position.y = Math.abs(Math.sin(npc.walkPhase)) * 0.06;
}

// Поза отхода: мелкий приставной шаг назад, руки чуть в стороны
function updateRetreatPose(npc, time, dt) {
  const { arms, legs, head, torso } = npc.parts;
  npc.walkPhase += dt * 6;
  const swing = Math.sin(npc.walkPhase) * 0.35;
  legs[0].rotation.x = swing;
  legs[1].rotation.x = -swing;
  arms[0].rotation.set(0, 0, -0.25);
  arms[1].rotation.set(0, 0, 0.25);
  torso.rotation.x = -0.06; // чуть отклонился назад
  torso.rotation.y = 0;
  head.rotation.x = 0;
  head.rotation.y = 0;
  npc.group.position.y = Math.abs(Math.sin(npc.walkPhase)) * 0.03;
}

// Базовая поза покоя + запуск анимации реквизита конкретного NPC
// «Смущённое» лицо для headpat: глаза-стрелочки > < и румянец вместо
// обычного взгляда, пока blushT > 0; потом всё возвращается как было
function updateBlushFace(npc) {
  const bf = npc.parts.blushFace;
  if (!bf) return;
  const on = npc.blushT > 0;
  for (const e of npc.parts.eyes) e.visible = !on;
  for (const p of npc.parts.pupils) p.visible = !on;
  for (const h of bf.happyEyes) h.visible = on;
  for (const c of bf.blushes) c.visible = on;
}

function updateIdlePose(npc, time, dt) {
  const g = npc.group;
  const { arms, legs, head, torso } = npc.parts;

  let y = Math.sin(time * 1.5 + npc.phase) * 0.04; // лёгкое «дыхание»
  // Реакция на headpat: затухающие подпрыгивания
  if (npc.reactT > 0) {
    npc.reactT -= dt;
    const left = Math.max(0, npc.reactT) / 0.9;
    y += Math.abs(Math.sin((0.9 - npc.reactT) * 14)) * 0.22 * left;
  }
  // Во время блуждания — лёгкая покачка при шаге
  if (npc.wander) y = Math.abs(Math.sin(npc.walkPhase)) * 0.05;
  g.position.y = y;

  legs[0].rotation.x = 0;
  legs[1].rotation.x = 0;
  torso.rotation.x = 0;
  torso.rotation.y = 0;
  head.rotation.x = 0;
  head.rotation.y = 0;
  arms[0].rotation.set(0, 0, 0);
  arms[1].rotation.set(0, 0, 0);

  // Шаг ногами при блуждании: руки и голова продолжают idle-анимацию
  // реквизита — она не прерывается дорогой
  if (npc.wander) {
    const swing = Math.sin(npc.walkPhase) * 0.45;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
  }

  const sway = Math.sin(time * 1.5 + npc.phase);
  switch (npc.prop.type) {
    case 'phone':
      updatePhone(npc, time, dt, sway);
      break;
    case 'bottle':
      updateBottle(npc, time, dt, sway);
      break;
    case 'vacuum':
      updateVacuum(npc, time, dt);
      break;
    case 'gym':
      updateGym(npc, time);
      break;
    case 'pockets':
      updatePockets(npc, time, dt);
      break;
    default:
      arms[0].rotation.x = sway * 0.06;
      arms[1].rotation.x = -sway * 0.06;
      break;
  }
}

function nextPhase(p, phase) {
  p.phase = phase;
  p.phaseT = 0;
}

// Макс: достаёт телефон из штанов, тыкает в него, при приближении убирает
const T_PHONE = { reach: 0.45, use: 3.0, lower: 0.45, wait: 2.2 };
function updatePhone(npc, time, dt, sway) {
  const p = npc.prop;
  const armR = npc.parts.arms[1];
  const head = npc.parts.head;
  npc.parts.arms[0].rotation.x = sway * 0.06;
  p.phaseT += dt;

  if (p.phase === 'reach') {
    const k = Math.min(1, p.phaseT / T_PHONE.reach);
    armR.rotation.x = -1.15 * k;
    head.rotation.x = 0.12 * k;
    p.phone.visible = k > 0.3;
    if (p.phaseT >= T_PHONE.reach) nextPhase(p, 'use');
  } else if (p.phase === 'use') {
    armR.rotation.x = -1.15 + Math.sin(time * 9) * 0.05; // тычет пальцем
    armR.rotation.z = Math.sin(time * 6.3) * 0.04;
    head.rotation.x = 0.28; // смотрит в экран
    p.phone.visible = true;
    if (p.phaseT >= T_PHONE.use) nextPhase(p, 'lower');
  } else if (p.phase === 'lower') {
    const k = Math.min(1, p.phaseT / T_PHONE.lower);
    armR.rotation.x = -1.15 * (1 - k);
    armR.rotation.z = 0;
    head.rotation.x = 0.28 * (1 - k);
    p.phone.visible = k < 0.7; // убирает в штаны
    if (p.phaseT >= T_PHONE.lower) nextPhase(p, 'wait');
  } else if (p.phaseT >= T_PHONE.wait) {
    nextPhase(p, 'reach');
  }
}

// Кабан: достаёт бутылку, пьёт, периодически убирает от лица; при приближении прячет
const T_BOTTLE = { reach: 0.5, drink: 1.5, lower: 0.5, hold: 2.4, stow: 0.5, wait: 3.0 };
function updateBottle(npc, time, dt, sway) {
  const p = npc.prop;
  const armR = npc.parts.arms[1];
  npc.parts.arms[0].rotation.x = sway * 0.06;
  p.phaseT += dt;

  if (p.phase === 'reach') {
    const k = Math.min(1, p.phaseT / T_BOTTLE.reach);
    armR.rotation.x = -2.25 * k;
    p.bottle.rotation.x = 0.98 * k; // запястье доворачивает горлышко к лицу
    p.bottle.visible = k > 0.3;
    if (p.phaseT >= T_BOTTLE.reach) nextPhase(p, 'drink');
  } else if (p.phase === 'drink') {
    armR.rotation.x = -2.25 + Math.sin(time * 3) * 0.04;
    p.bottle.rotation.x = 0.98 + Math.sin(time * 8) * 0.07; // «глуп-глуп»
    p.bottle.visible = true;
    if (p.phaseT >= T_BOTTLE.drink) {
      p.count++;
      nextPhase(p, 'lower');
    }
  } else if (p.phase === 'lower') {
    const k = Math.min(1, p.phaseT / T_BOTTLE.lower);
    armR.rotation.x = -2.25 + 1.25 * k; // убирает от лица к груди
    p.bottle.rotation.x = 0.98 - 0.13 * k;
    p.bottle.visible = true;
    if (p.phaseT >= T_BOTTLE.lower) nextPhase(p, 'hold');
  } else if (p.phase === 'hold') {
    armR.rotation.x = -1.0 + Math.sin(time * 1.5 + npc.phase) * 0.03;
    p.bottle.rotation.x = 0.85;
    p.bottle.visible = true;
    if (p.phaseT >= T_BOTTLE.hold) nextPhase(p, p.count % 3 === 2 ? 'stow' : 'reach');
  } else if (p.phase === 'stow') {
    const k = Math.min(1, p.phaseT / T_BOTTLE.stow);
    armR.rotation.x = -1.0 * (1 - k);
    p.bottle.rotation.x = 0.85 * (1 - k);
    p.bottle.visible = k < 0.5; // прячет в карман
    if (p.phaseT >= T_BOTTLE.stow) nextPhase(p, 'wait');
  } else if (p.phaseT >= T_BOTTLE.wait) {
    nextPhase(p, 'reach');
  }
}

// Фил: достаёт робот-пылесос и ковыряется в нём отвёрткой
const T_VACUUM = { lift: 0.5, work: 3.2, lower: 0.5, wait: 2.4 };
function updateVacuum(npc, time, dt) {
  const p = npc.prop;
  const armL = npc.parts.arms[0];
  const armR = npc.parts.arms[1];
  p.phaseT += dt;

  if (p.phase === 'lift') {
    const k = Math.min(1, p.phaseT / T_VACUUM.lift);
    armL.rotation.x = -1.0 * k;
    armL.rotation.z = 0.35 * k;
    armR.rotation.x = -1.1 * k;
    armR.rotation.z = -0.4 * k;
    p.vacuum.visible = k > 0.3;
    p.screwdriver.visible = k > 0.3;
    if (p.phaseT >= T_VACUUM.lift) nextPhase(p, 'work');
  } else if (p.phase === 'work') {
    armL.rotation.x = -1.0 + Math.sin(time * 2) * 0.03;
    armL.rotation.z = 0.35;
    armR.rotation.x = -1.1 + Math.sin(time * 9) * 0.15; // ковыряет отвёрткой
    armR.rotation.z = -0.4 + Math.sin(time * 7) * 0.08;
    p.vacuum.visible = true;
    p.screwdriver.visible = true;
    if (p.phaseT >= T_VACUUM.work) nextPhase(p, 'lower');
  } else if (p.phase === 'lower') {
    const k = Math.min(1, p.phaseT / T_VACUUM.lower);
    armL.rotation.x = -1.0 * (1 - k);
    armL.rotation.z = 0.35 * (1 - k);
    armR.rotation.x = -1.1 * (1 - k);
    armR.rotation.z = -0.4 * (1 - k);
    p.vacuum.visible = k < 0.6;
    p.screwdriver.visible = k < 0.6;
    if (p.phaseT >= T_VACUUM.lower) nextPhase(p, 'wait');
  } else if (p.phaseT >= T_VACUUM.wait) {
    nextPhase(p, 'lift');
  }
}

// Серега: физкультурная разминка (без реквизита, всё тело)
function updateGym(npc, time) {
  const { arms, torso, head } = npc.parts;
  const t = time * 2.6 + npc.phase;
  arms[0].rotation.x = -1.5 + Math.sin(t) * 1.3; // махи руками вперёд-вверх
  arms[1].rotation.x = -1.5 + Math.sin(t + Math.PI) * 1.3;
  arms[0].rotation.z = -0.3; // руки чуть в стороны
  arms[1].rotation.z = 0.3;
  torso.rotation.y = Math.sin(t * 0.5) * 0.3; // скручивания корпуса
  head.rotation.y = Math.sin(t * 0.5) * 0.35;
  head.rotation.x = 0.08;
  npc.group.position.y += Math.abs(Math.sin(t)) * 0.05; // подпрыгивание
}

// Германикус: выворачивает белые карманы — показывает, что они пустые.
// Референс: в покое карманы свёрнуты и невидимы, руки по швам; вывернутые —
// раскрываются у пояса белым треугольным мешком наружу-вверх, руки
// растопырены в стороны. Фаза flip раскрывает, show держит раскрытыми,
// back сворачивает обратно.
const T_POCKETS = { flip: 0.4, show: 2.4, back: 0.4, wait: 2.8 };
function updatePockets(npc, time, dt) {
  const p = npc.prop;
  const { arms } = npc.parts;
  p.phaseT += dt;

  // k: 0 — карманы свёрнуты и скрыты, руки по швам;
  // 1 — карманы вывернуты полностью, руки растопырены
  const setOpen = (k) => {
    p.pockets.forEach((pocket) => {
      const s = pocket.userData.side;
      pocket.visible = k > 0.02;
      pocket.scale.setScalar(Math.max(k, 0.001));
      // при k=0 подвёрнут внутрь торса, при k=1 раскрыт; болтается пустым
      pocket.rotation.z = s * (0.9 * (1 - k) + Math.sin(time * 6 + s * 1.7) * 0.06 * k);
    });
    arms[0].rotation.set(-0.2 * k, 0, -0.8 * k);
    arms[1].rotation.set(-0.2 * k, 0, 0.8 * k);
  };

  if (p.phase === 'flip') {
    const k = Math.min(1, p.phaseT / T_POCKETS.flip);
    setOpen(k);
    if (p.phaseT >= T_POCKETS.flip) nextPhase(p, 'show');
  } else if (p.phase === 'show') {
    setOpen(1);
    if (p.phaseT >= T_POCKETS.show) nextPhase(p, 'back');
  } else if (p.phase === 'back') {
    const k = Math.min(1, p.phaseT / T_POCKETS.back);
    setOpen(1 - k);
    if (p.phaseT >= T_POCKETS.back) nextPhase(p, 'wait');
  } else if (p.phaseT >= T_POCKETS.wait) {
    nextPhase(p, 'flip');
  } else {
    setOpen(0); // в покое карманы свёрнуты и скрыты
  }
}

// Быстро убрать весь реквизит (игрок подошёл)
function hideProp(npc) {
  const p = npc.prop;
  p.phase = 'wait';
  p.phaseT = 0;
  if (p.phone) p.phone.visible = false;
  if (p.bottle) p.bottle.visible = false;
  if (p.vacuum) p.vacuum.visible = false;
  if (p.screwdriver) p.screwdriver.visible = false;
  if (p.pockets)
    for (const flap of p.pockets) {
      flap.visible = false;
      flap.scale.setScalar(0.001);
      flap.rotation.z = 0;
    }
  npc.parts.arms[0].rotation.set(0, 0, 0);
  npc.parts.arms[1].rotation.set(0, 0, 0);
}

// ---------------- «Стояние» после headpat ----------------
// NPC стоит на месте столько же, сколько длится оглушение от биты: не
// блуждает, не боится игрока и не крутится за ним (сохраняет направление
// на момент headpat); подпрыгивает (reactT) и держит «смущённое» лицо.
// По окончании таймера — побег в случайную точку другого квадранта двора.
function updatePatting(npc, time, dt, colliders) {
  npc.stateT += dt;
  if (npc.blushT > 0) npc.blushT -= dt;
  updateBlushFace(npc);

  // стоим на месте в том же направлении: за игроком не доворачиваемся

  updateIdlePose(npc, time, dt); // дыхание, подпрыгивание (reactT), реквизит

  if (npc.stateT >= INTERACTION.knockedDuration) {
    npc.state = 'idle';
    npc.stateT = 0;
    startFlee(npc, colliders); // после «стояния» — побег и неуязвимость
  }
}

// ---------------- «Нокаут» и подъём ----------------
function updateDowned(npc, time, dt, colliders) {
  npc.stateT += dt;
  const k = 1 - Math.exp(-8 * dt); // плавный перехват позы

  if (npc.state === 'knocked') {
    // сидит на полу, звёздочки кружат над головой
    lerpPose(npc, { y: -0.5, leg: -1.3, torso: -0.3, head: -0.18, arm: -0.5 }, k);
    npc.stars.rotation.y += dt * 3;
    npc.stars.position.y = 2.05 + Math.sin(time * 2 + npc.phase) * 0.08;

    if (npc.stateT >= INTERACTION.knockedDuration) {
      npc.state = 'getup';
      npc.stateT = 0;
    }
  } else {
    // встаёт: поза возвращается, звёздочки тают
    lerpPose(npc, { y: 0, leg: 0, torso: 0, head: 0, arm: 0 }, k);
    npc.stars.rotation.y += dt * 6;
    const fade = Math.max(0.001, 1 - npc.stateT / INTERACTION.getupDuration);
    npc.stars.scale.setScalar(fade);

    if (npc.stateT >= INTERACTION.getupDuration) {
      npc.state = 'idle';
      npc.stateT = 0;
      npc.stars.visible = false;
      npc.stars.scale.setScalar(1);
      // после подъёма — убегает в случайную точку другого квадранта двора
      // и некоторое время неуязвим к Bonk/headpat
      startFlee(npc, colliders);
    }
  }
}

// Плавный переход конечностей и корпуса NPC к целевой позе
function lerpPose(npc, target, k) {
  const g = npc.group;
  const p = npc.parts;
  g.position.y += (target.y - g.position.y) * k;
  p.legs[0].rotation.x += (target.leg - p.legs[0].rotation.x) * k;
  p.legs[1].rotation.x += (target.leg - p.legs[1].rotation.x) * k;
  p.torso.rotation.x += (target.torso - p.torso.rotation.x) * k;
  p.head.rotation.x += (target.head - p.head.rotation.x) * k;
  p.head.rotation.y += (0 - p.head.rotation.y) * k;
  p.arms[0].rotation.x += (target.arm - p.arms[0].rotation.x) * k;
  p.arms[1].rotation.x += (target.arm - p.arms[1].rotation.x) * k;
}