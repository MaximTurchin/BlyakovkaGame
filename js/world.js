import * as THREE from 'three';
import { WORLD } from './config.js';
import { Colliders } from './collision.js';

// Двор по карте (вид сверху): забор по периметру с калиткой на дорогу,
// двухэтажный дом ближе к дороге (внутрь можно войти через оранжевую дверь),
// сарай, туалет, крыльцо, газон с проходимыми кустами, цветками и деревьями,
// стол с двумя лавочками и мангал между домом и сараем (наверх можно
// запрыгнуть), дорога южнее двора с внешним забором и двумя машинами во всю
// её ширину. Дневное освещение.
// Возвращает { colliders } — препятствия для физики игрока и NPC.

const ORANGE = 0xe07b28; // цвет дверей и калитки (как на карте)

export function buildWorld(scene) {
  const colliders = new Colliders();

  // --- Небо и туман (день) ---
  scene.background = new THREE.Color(0x8fc7e8);
  scene.fog = new THREE.Fog(0x8fc7e8, 70, 170);

  // --- Освещение ---
  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x5a7d4a, 0.85));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(28, 42, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // --- Земля: газон и дорога ---
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(84, 92), // покрывает карту 51.2 × 69.8 с запасом
    new THREE.MeshStandardMaterial({ color: 0x5c9a44, roughness: 1 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(0, 0, -4);
  grass.receiveShadow = true;
  scene.add(grass);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(51.2, 10), // длина — по линии заборов (x ±25.6)
    new THREE.MeshStandardMaterial({ color: 0x3c3c42, roughness: 0.95 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.01, 25);
  road.receiveShadow = true;
  scene.add(road);

  // Разметка: прерывистая линия по центру дороги
  const dashGeo = new THREE.BoxGeometry(1.8, 0.02, 0.16);
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xd9d9c6, roughness: 0.8 });
  for (let x = -24; x <= 24; x += 4) {
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.position.set(x, 0.03, 25);
    scene.add(dash);
  }

  // --- Строения и озеленение ---
  buildFence(scene, colliders);
  buildHouse(scene, colliders);
  buildShed(scene, colliders);
  buildToilet(scene, colliders);
  buildTrees(scene, colliders);
  buildBushes(scene);
  buildFurniture(scene, colliders);
  buildCars(scene, colliders);
  buildFlowers(scene, colliders); // после мебели: цветки обходят и её

  return { colliders };
}

// ---------------- Забор ----------------
// Чёрный забор: столбы + три перекладины. Он огораживает двор, а западная
// и восточная линии продолжаются вдоль дороги до внешнего забора по южной
// стороне дороги — дорога получается закрытым «карманом» с единственным
// входом через калитку. В южной стороне двора — калитка (оранжевая).
function buildFence(scene, colliders) {
  const { minX, maxX, minZ, maxZ } = WORLD.yard;
  const roadZ = WORLD.road.maxZ; // внешний забор — южная граница дороги
  const gate = WORLD.gate;
  const H = WORLD.fenceHeight;

  const postMat = new THREE.MeshStandardMaterial({ color: 0x26262b, roughness: 0.8 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x2e2e34, roughness: 0.8 });
  const postGeo = new THREE.BoxGeometry(0.16, H, 0.16);

  // Отрезки забора: [x1, z1, x2, z2]
  const runs = [
    [minX, minZ, maxX, minZ], // север (двор)
    [minX, minZ, minX, roadZ], // запад — продлён вдоль дороги
    [maxX, minZ, maxX, roadZ], // восток — продлён вдоль дороги
    [minX, maxZ, gate.minX, maxZ], // юг двора, левее калитки
    [gate.maxX, maxZ, maxX, maxZ], // юг двора, правее калитки
    [minX, roadZ, maxX, roadZ], // внешний забор по южной стороне дороги
  ];

  for (const [x1, z1, x2, z2] of runs) {
    const horizontal = z1 === z2;
    const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;

    // Столбы через ~3 единицы
    const count = Math.max(2, Math.round(len / 3) + 1);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(horizontal ? x1 + (x2 - x1) * t : x1, H / 2, horizontal ? z1 : z1 + (z2 - z1) * t);
      post.castShadow = true;
      scene.add(post);
    }

    // Перекладины
    for (const y of [0.55, 1.35, 2.15]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(horizontal ? len : 0.1, 0.12, horizontal ? 0.1 : len),
        railMat
      );
      rail.position.set(cx, y, cz);
      rail.castShadow = true;
      scene.add(rail);
    }

    // Коллайдер: тонкий прямоугольник вдоль отрезка
    if (horizontal) colliders.addBox(Math.min(x1, x2), Math.max(x1, x2), cz - 0.15, cz + 0.15);
    else colliders.addBox(cx - 0.15, cx + 0.15, Math.min(z1, z2), Math.max(z1, z2));
  }

  // Калитка: оранжевые столбы, перекладина и распахнутая во двор створка
  const gateMat = new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.6 });
  for (const x of [gate.minX, gate.maxX]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, H + 0.2, 0.2), gateMat);
    post.position.set(x, (H + 0.2) / 2, maxZ);
    post.castShadow = true;
    scene.add(post);
  }
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(gate.maxX - gate.minX + 0.2, 0.14, 0.14),
    gateMat
  );
  bar.position.set((gate.minX + gate.maxX) / 2, H + 0.05, maxZ);
  scene.add(bar);

  const leaf = new THREE.Group();
  leaf.position.set(gate.minX, 0, maxZ);
  leaf.rotation.y = 1.9; // распахнута во двор
  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, H - 0.4, 0.08), gateMat);
  panel.position.set(0.95, (H - 0.4) / 2, 0);
  panel.castShadow = true;
  leaf.add(panel);
  scene.add(leaf);
}

// ---------------- Дом ----------------
// Двухэтажный: пятно 16×12, центр (-14, 10) — южная стена почти у дороги.
// Вход — оранжевая дверь в СЕВЕРНОЙ стене (противоположной дороге),
// распахнута внутрь; крыльцо тоже с северной стороны. Окна в два ряда
// (по этажу), между этажами — декоративный пояс.
function buildHouse(scene, colliders) {
  // Пятно и центр двери берутся из config (WORLD.house): те же данные
  // использует npc.js, чтобы вести NPC к двери при выходе из дома
  const h = WORLD.house;
  const x0 = h.minX;
  const x1 = h.maxX;
  const z0 = h.minZ; // север (двор, стена с дверью)
  const z1 = h.maxZ; // юг (дорога)
  const cx = h.doorX; // центр дома = центр двери
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  const wallH = 6.0; // два этажа
  const t = 0.3; // толщина стен
  const doorW = 2.2;
  const doorX0 = cx - doorW / 2;
  const doorX1 = cx + doorW / 2;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 0.9 });
  const wall = (minX, maxX, minZ, maxZ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, wallH, maxZ - minZ), wallMat);
    m.position.set((minX + maxX) / 2, wallH / 2, (minZ + maxZ) / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    colliders.addBox(minX, maxX, minZ, maxZ);
  };

  wall(x0, doorX0, z0, z0 + t); // северная, левее двери
  wall(doorX1, x1, z0, z0 + t); // северная, правее двери
  wall(x0, x0 + t, z0 + t, z1 - t); // западная
  wall(x1 - t, x1, z0 + t, z1 - t); // восточная
  wall(x0, x1, z1 - t, z1); // южная (стена со стороны дороги)

  // Перемычка над дверью: закрывает дыру во втором этаже над входом (северная
  // стена собрана из двух сегментов полной высоты, и над проёмом остаётся пустота).
  // Коллайдера нет: проём остаётся проходимым, а низ перемычки (y = 2.4) выше
  // вершины прыжка игрока (~1.8).
  const doorTop = 2.4;
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(doorW, wallH - doorTop, t),
    wallMat
  );
  lintel.position.set(cx, doorTop + (wallH - doorTop) / 2, z0 + t / 2);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  scene.add(lintel);

  // Пояс между этажами — тонкая рамка по периметру на высоте этажей
  const beltMat = new THREE.MeshStandardMaterial({ color: 0xbfae8e, roughness: 0.85 });
  const beltY = 3.0;
  for (const [bx, bz, bw, bd] of [
    [cx, z0 - 0.04, w + 0.16, 0.16], // север
    [cx, z1 + 0.04, w + 0.16, 0.16], // юг
    [x0 - 0.04, cz, 0.16, d + 0.16], // запад
    [x1 + 0.04, cz, 0.16, d + 0.16], // восток
  ]) {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.22, bd), beltMat);
    belt.position.set(bx, beltY, bz);
    belt.castShadow = true;
    scene.add(belt);
  }

  // Пол внутри (первый этаж; второй — только фасад, внутрь не ведёт)
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(w - 2 * t, 0.06, d - 2 * t),
    new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.85 })
  );
  floor.position.set(cx, 0.03, cz);
  floor.receiveShadow = true;
  scene.add(floor);

  // Четырёхскатная крыша: у конуса на 4 стороны базис — ромб, поэтому
  // геометрия повёрнута на 45° заранее (rotateY), чтобы скаты легли параллельно
  // стенам; масштаб даёт свес 0.5 по периметру.
  const roofGeo = new THREE.ConeGeometry(1, 3.4, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(
    roofGeo,
    new THREE.MeshStandardMaterial({ color: 0x8a4a3a, roughness: 0.8, flatShading: true })
  );
  roof.scale.set((w / 2 + 0.5) * Math.SQRT2, 1, (d / 2 + 0.5) * Math.SQRT2);
  roof.position.set(cx, wallH + 1.7, cz);
  roof.castShadow = true;
  scene.add(roof);

  // Оранжевая дверь в северной стене, распахнутая внутрь дома
  const doorMat = new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.55 });
  const leaf = new THREE.Group();
  leaf.position.set(doorX0 + 0.05, 0, z0 + t / 2);
  leaf.rotation.y = -1.35; // створка уходит вглубь дома (+Z от северной стены)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.2, 2.4, 0.08), doorMat);
  panel.position.set((doorW - 0.2) / 2, 1.2, 0);
  panel.castShadow = true;
  leaf.add(panel);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd8c060, metalness: 0.6, roughness: 0.3 })
  );
  knob.position.set(doorW - 0.45, 1.15, -0.08);
  leaf.add(knob);
  scene.add(leaf);

  // Окна в два ряда: первый и второй этаж, выступают наружу на 6 см
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4de, roughness: 0.15, metalness: 0.1 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xf2ede0, roughness: 0.7 });
  const rows = [1.8, 4.5]; // центр окна по высоте этажа
  const win = (wx, wy, wz, alongX) => {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? 1.7 : 0.08, 1.4, alongX ? 0.08 : 1.7),
      frameMat
    );
    frame.position.set(wx, wy, wz);
    scene.add(frame);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? 1.5 : 0.1, 1.2, alongX ? 0.1 : 1.5),
      glassMat
    );
    glass.position.set(wx, wy, wz);
    scene.add(glass);
  };
  for (const wy of rows) {
    // южная стена (лицом к дороге) — два окна
    win(cx - 4, wy, z1 + 0.02, true);
    win(cx + 4, wy, z1 + 0.02, true);
    // северная стена — по окну по краям от двери
    win(cx - 5.5, wy, z0 - 0.02, true);
    win(cx + 5.5, wy, z0 - 0.02, true);
    // восточная и западная стены — по одному окну
    win(x1 + 0.02, wy, cz, false);
    win(x0 - 0.02, wy, cz, false);
  }

  // Крыльцо: бетонная площадка перед дверью — с северной стороны (не препятствие)
  const porch = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.08, 2.6),
    new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 })
  );
  porch.position.set(cx, 0.04, h.doorOutZ);
  porch.receiveShadow = true;
  scene.add(porch);
}

// ---------------- Сарай ----------------
// Глухой деревянный сарай на северо-западе (7×5).
function buildShed(scene, colliders) {
  const cx = -21; // перенесён: был x=-24 — суженная карта, сарай залез бы за забор
  const cz = -24;
  const w = 7;
  const d = 5;
  const h = 2.6;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.95 })
  );
  body.position.set(cx, h / 2, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  const roofGeo = new THREE.ConeGeometry(1, 1.6, 4);
  roofGeo.rotateY(Math.PI / 4); // ромб конуса -> скаты параллельно стенам
  const roof = new THREE.Mesh(
    roofGeo,
    new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.85, flatShading: true })
  );
  roof.scale.set((w / 2 + 0.4) * Math.SQRT2, 1, (d / 2 + 0.4) * Math.SQRT2);
  roof.position.set(cx, h + 0.8, cz);
  roof.castShadow = true;
  scene.add(roof);

  // Дверь на южной стороне
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 2.0, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.9 })
  );
  door.position.set(cx, 1.0, cz + d / 2 + 0.02);
  scene.add(door);

  colliders.addBox(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
}

// ---------------- Туалет ----------------
// Небольшой туалет на северо-востоке (4×4) с оранжевой дверью. Стены полые:
// в западной стене — прозрачное окно, через которое виден интерьер; в центре
// внутри — большая коричневая куча. Коллайдер — всё пятно: туалет декоративный,
// войти в него нельзя (как и раньше).
function buildToilet(scene, colliders) {
  const cx = 22; // перенесён: был x=24 — суженная карта, туалет залез бы за забор
  const cz = -24;
  const w = 4;
  const d = 4;
  const h = 2.8;
  const t = 0.25; // толщина стен
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.9 });
  const wall = (minX, maxX, minZ, maxZ, y0, y1) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(maxX - minX, y1 - y0, maxZ - minZ),
      wallMat
    );
    m.position.set((minX + maxX) / 2, (y0 + y1) / 2, (minZ + maxZ) / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  };

  // Окно в западной стене: проём 1.4 в ширину по центру стены, по высоте 1.3..2.3
  const winZ0 = cz - 0.7;
  const winZ1 = cz + 0.7;
  const winY0 = 1.3;
  const winY1 = 2.3;

  wall(x0, x1, z0, z0 + t, 0, h); // северная
  wall(x1 - t, x1, z0 + t, z1 - t, 0, h); // восточная
  wall(x0, x1, z1 - t, z1, 0, h); // южная (со стороны двери)
  wall(x0, x0 + t, z0 + t, winZ0, 0, h); // западная: левее окна
  wall(x0, x0 + t, winZ1, z1 - t, 0, h); // западная: правее окна
  wall(x0, x0 + t, winZ0, winZ1, 0, winY0); // под окном
  wall(x0, x0 + t, winZ0, winZ1, winY1, h); // над окном

  // Прозрачное стекло в проёме окна
  const pane = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, winY1 - winY0, winZ1 - winZ0),
    new THREE.MeshStandardMaterial({
      color: 0xbfe3f0,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.35,
    })
  );
  pane.position.set(x0 + t / 2, (winY0 + winY1) / 2, cz);
  scene.add(pane);

  // Пол внутри
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(w - 2 * t, 0.06, d - 2 * t),
    new THREE.MeshStandardMaterial({ color: 0x8d867a, roughness: 0.95 })
  );
  floor.position.set(cx, 0.03, cz);
  floor.receiveShadow = true;
  scene.add(floor);

  // Тёплая лампочка внутри: в тени куча иначе почти не видна
  const lamp = new THREE.PointLight(0xffe6b8, 8, 8, 2);
  lamp.position.set(cx, 2.4, cz);
  scene.add(lamp);

  // Большая коричневая куча в центре внутри: три «порция» и кончик сверху
  const poopMat = new THREE.MeshStandardMaterial({
    color: 0x6b4226,
    roughness: 0.55,
    emissive: 0x2a1608,
    emissiveIntensity: 0.4, // слегка светится, чтобы читалась в тени
  });
  const poop = new THREE.Group();
  const tiers = [
    // [радиус сферы, сжатие по Y, высота центра]
    [1.0, 0.55, 0.55],
    [0.72, 0.6, 1.15],
    [0.45, 0.65, 1.62],
  ];
  for (const [r, sy, y] of tiers) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), poopMat);
    m.scale.y = sy;
    m.position.y = y;
    m.castShadow = true;
    poop.add(m);
  }
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 12), poopMat);
  tip.position.y = 2.0;
  tip.castShadow = true;
  poop.add(tip);
  poop.position.set(cx, 0, cz); // центр туалета
  scene.add(poop);

  const roofGeo = new THREE.ConeGeometry(1, 1.4, 4);
  roofGeo.rotateY(Math.PI / 4); // ромб конуса -> скаты параллельно стенам
  const roof = new THREE.Mesh(
    roofGeo,
    new THREE.MeshStandardMaterial({ color: 0x55555e, roughness: 0.85, flatShading: true })
  );
  roof.scale.set((w / 2 + 0.4) * Math.SQRT2, 1, (d / 2 + 0.4) * Math.SQRT2);
  roof.position.set(cx, h + 0.7, cz);
  roof.castShadow = true;
  scene.add(roof);

  // Оранжевая дверь на южной стороне
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 2.1, 0.08),
    new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.55 })
  );
  door.position.set(cx, 1.05, cz + d / 2 + 0.02);
  scene.add(door);

  colliders.addBox(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
}

// ---------------- Деревья ----------------
// Ствол — коллайдер-круг, крона — над игроком.
function buildTrees(scene, colliders) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7d38, roughness: 0.9 });
  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 2.4, 10);
  const crownGeo = new THREE.SphereGeometry(1.7, 12, 10);

  const spots = [
    [-23, -7], // перенесён: был [-27, -8] — за границей сузившейся карты
    [-8, -18],
    [6, -26],
    [20, -10],
    [23, 2], // перенесён: был [27, 2] — за границей сузившейся карты
    [-24, -13], // перенесён: был [-28, -14] — за границей сузившейся карты
    [12, 12],
  ];
  for (const [x, z] of spots) {
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(x, 1.2, z);
    trunk.castShadow = true;
    scene.add(trunk);

    const crown = new THREE.Mesh(crownGeo, leafMat);
    crown.position.set(x, 3.3, z);
    crown.scale.y = 1.15;
    crown.castShadow = true;
    scene.add(crown);

    colliders.addCircle(x, z, 0.55);
  }
}

// ---------------- Кусты ----------------
// Проходимые: коллизий нет, только визуал.
function buildBushes(scene) {
  const mats = [
    new THREE.MeshStandardMaterial({ color: 0x4d8f3f, roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: 0x5da04a, roughness: 0.95 }),
  ];
  const geo = new THREE.SphereGeometry(0.95, 10, 8);
  const spots = [
    [-23, -30], // перенесён: был [-28, -28] — за границей сузившейся карты
    [-23, 3], // перенесён: был [-27, 3] — за границей сузившейся карты
    [-12, -27],
    [2, -29],
    [16, -27],
    [23, -29], // перенесён: был [28, -26] — за границей сузившейся карты
    [24, 7], // перенесён: был [29, 7] — за границей сузившейся карты
    [15, 15],
    [-5, 17], // перенесено: было [-16, 14] — под новым домом
  ];
  spots.forEach(([x, z], i) => {
    const bush = new THREE.Mesh(geo, mats[i % 2]);
    bush.position.set(x, 0.55, z);
    bush.scale.set(1, 0.72, 1);
    bush.castShadow = true;
    scene.add(bush);
  });
}

// ---------------- Стол, лавочки и мангал ----------------
// Перенесены в пространство между домом и сараем (севернее дома, западнее
// центра двора).
function buildFurniture(scene, colliders) {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.85 });

  // Стол
  const tx = -13;
  const tz = -8;
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 1.6), woodMat);
  top.position.set(tx, 0.78, tz);
  top.castShadow = true;
  scene.add(top);
  const legGeo = new THREE.BoxGeometry(0.12, 0.78, 0.12);
  for (const [lx, lz] of [
    [-1.45, -0.65],
    [1.45, -0.65],
    [-1.45, 0.65],
    [1.45, 0.65],
  ]) {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(tx + lx, 0.39, tz + lz);
    scene.add(leg);
  }
  // Стол: верхняя грань 0.84 — на стол можно запрыгнуть и стоять
  colliders.addBox(tx - 1.6, tx + 1.6, tz - 0.8, tz + 0.8, 0.84);

  // Две лавочки по бокам стола
  for (const bz of [tz - 2.3, tz + 2.3]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.55), woodMat);
    seat.position.set(tx, 0.45, bz);
    seat.castShadow = true;
    scene.add(seat);
    for (const lx of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.5), woodMat);
      leg.position.set(tx + lx, 0.225, bz);
      scene.add(leg);
    }
    // Сиденье 0.5 — на лавочку тоже можно запрыгнуть
    colliders.addBox(tx - 1.4, tx + 1.4, bz - 0.28, bz + 0.28, 0.5);
  }

  // Мангал: тлеющие угли и решётка
  const gx = -18.5;
  const gz = -13.5;
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x333338, roughness: 0.5, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.8), metalMat);
  body.position.set(gx, 0.75, gz);
  body.castShadow = true;
  scene.add(body);
  const coals = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.06, 0.6),
    new THREE.MeshStandardMaterial({ color: 0x551a08, emissive: 0xff5a1f, emissiveIntensity: 1.4 })
  );
  coals.position.set(gx, 1.01, gz);
  scene.add(coals);
  const grate = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.05, 0.84), metalMat);
  grate.position.set(gx, 1.09, gz);
  scene.add(grate);
  for (const [lx, lz] of [
    [-0.55, -0.3],
    [0.55, -0.3],
    [-0.55, 0.3],
    [0.55, 0.3],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), metalMat);
    leg.position.set(gx + lx, 0.25, gz + lz);
    scene.add(leg);
  }
  // Решётка мангала ~1.12 — на мангал можно запрыгнуть (прыжок ~1.8)
  colliders.addBox(gx - 0.7, gx + 0.7, gz - 0.45, gz + 0.45, 1.12);
}

// ---------------- Машины на дороге ----------------
// Машины стоят поперёк дороги и каждой — во всю её ширину (примерно 10
// единиц по Z): получается естественный забор дороги. Проход между ними —
// только по центру, где стартует Светланикус. Такси слева, синий справа.
function buildCars(scene, colliders) {
  buildCar(scene, colliders, -20, 25, 0xf2c230, true);
  buildCar(scene, colliders, 20, 25, 0x3a6ea8, false);
}

function buildCar(scene, colliders, cx, cz, color, taxi) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x22303c, roughness: 0.15, metalness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.7 });

  const L = 9.4; // длина — во всю ширину дороги (вдоль Z)
  const W = 2.4; // ширина (вдоль X)

  // Кузов: низ 0.25, верх 1.45 — линия остекления. Пропорции как у настоящего
  // автомобиля: высокий «борт» с капотом и багажником, компактная кабина
  // сверху (Body: bottom 0.25, top 1.45 — the glazing line. Proportions like a real
  // car: a high "side" with hood and trunk, a compact cabin on top)
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, 1.2, L), bodyMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  // Остекление кабины: лента по бортам в средней части (~половина длины),
  // тёмные стёкла торцов; спереди и сзади — глухие капот/багажник
  // (Cabin glazing: a strip along the sides in the middle section (~half the length),
  // dark glass on the end faces; in front and behind — solid hood/trunk)
  const cabL = L - 4.6;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.6, cabL), glassMat);
  cabin.position.y = 1.75;
  cabin.castShadow = true;
  g.add(cabin);
  // Стойки кабины по углам (cabin pillars at the corners)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.12), bodyMat);
      pillar.position.set(sx * (W / 2 - 0.12), 1.75, sz * (cabL / 2 - 0.06));
      g.add(pillar);
    }
  }

  // Крыша — только над кабиной, чуть свисает по бортам (roof — only over the cabin, slightly overhangs the sides)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.12, cabL + 0.3), bodyMat);
  roof.position.y = 2.11;
  roof.castShadow = true;
  g.add(roof);

  // Бамперы и пороги
  for (const sz of [-1, 1]) {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.28, 0.22), trimMat);
    bumper.position.set(0, 0.42, sz * (L / 2 - 0.05));
    g.add(bumper);
  }
  for (const sx of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, L - 1.6), trimMat);
    skirt.position.set(sx * (W / 2 + 0.02), 0.36, 0);
    g.add(skirt);
  }

  // Колёса: ось вдоль X, четыре по бортам
  const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14);
  for (const [wx, wz] of [
    [-W / 2, -3.3],
    [W / 2, -3.3],
    [-W / 2, 3.3],
    [W / 2, 3.3],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.45, wz);
    g.add(wheel);
  }

  // Фары
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xf5edc8, roughness: 0.3 });
  for (const sx of [-0.7, 0.7]) {
    for (const sz of [-1, 1]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.06), lightMat);
      head.position.set(sx, 0.95, sz * (L / 2 + 0.01));
      g.add(head);
    }
  }

  if (taxi) {
    // Крышечка такси
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.28, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xf5f0e0, roughness: 0.5 })
    );
    sign.position.set(0, 2.87, 0);
    g.add(sign);
  }

  g.position.set(cx, 0, cz);
  scene.add(g);

  // Коллайдер на всю ширину машины — часть «забора» дороги
  colliders.addBox(cx - W / 2 - 0.15, cx + W / 2 + 0.15, cz - L / 2 - 0.1, cz + L / 2 + 0.1);
}

// ---------------- Цветы ----------------
// 10 цветков в случайных свободных точках двора: только визуал, коллизий нет
// (как у кустов). Позиции случайны при каждом запуске; точки на крыльце и
// под препятствиями не выбираются. У каждой — случайный цвет, наклон и размер.
function buildFlowers(scene, colliders) {
  const yard = WORLD.yard;
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f7d38, roughness: 0.9 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.6 });
  const petalMats = [0xe05252, 0xf0e060, 0xe88ac0, 0xf5f5f0, 0xb070e0].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
  );
  const stemGeo = new THREE.CylinderGeometry(0.02, 0.035, 0.36, 6);
  const petalGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const coreGeo = new THREE.SphereGeometry(0.045, 8, 6);

  for (let i = 0; i < 10; i++) {
    // Случайная свободная точка двора с отступом от заборов
    let x = 0;
    let z = 0;
    for (let attempt = 0; attempt < 60; attempt++) {
      x = yard.minX + 1.5 + Math.random() * (yard.maxX - yard.minX - 3);
      z = yard.minZ + 1.5 + Math.random() * (yard.maxZ - yard.minZ - 3);
      // Не сажать цветки на крыльце перед дверью дома
      if (x > -16.6 && x < -11.4 && z > 0.9 && z < 4.5) continue;
      if (colliders.isFree(x, z, 0.6)) break;
    }

    const flower = new THREE.Group();
    flower.position.set(x, 0, z);
    flower.rotation.y = Math.random() * Math.PI * 2;
    flower.rotation.z = (Math.random() - 0.5) * 0.25; // лёгкий наклон
    flower.scale.setScalar(0.9 + Math.random() * 0.5);
    flower.userData.flower = true; // метка для автотестов

    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.y = 0.18;
    flower.add(stem);

    const petalMat = petalMats[Math.floor(Math.random() * petalMats.length)];
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.position.set(Math.cos(a) * 0.085, 0.38, Math.sin(a) * 0.085);
      petal.scale.y = 0.6;
      flower.add(petal);
    }
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 0.4;
    flower.add(core);

    scene.add(flower);
  }
}