import * as THREE from 'three';

// Плавная интерполяция углов по кратчайшей дуге (общая у персонажей)
export function lerpAngle(current, target, t) {
  let delta = (target - current) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * t;
}

// Фабрика человечка из примитивов: торс-капсула, голова, глаза,
// руки и ножки на pivot-группах (удобно анимировать).
// «Лицо» персонажа смотрит вдоль +Z.
//
// Опции:
//   bodyColor, skinColor, scale — базовые цвета и размер;
//   outfit: 'suit' (костюм с рубашкой и галстуком) | 'police' (форма с фуражкой
//           и нагрудным знаком) | 'taxi' (жёлтая форма водителя с воротником
//           и бейджем) | 'helmet' (велосипедный шлем) | null;
//   belly — широкое тело (1.5) с выступающим пузом под футболкой;
//   pockets — выворачивающиеся белые карманы у пояса; parts.pockets — pivot-группы
//           карманов (scale — степень выворачивания, 0 — свёрнут и скрыт);
//   blushFace — «смущённое» лицо для headpat (> < глаза + румянец, скрыто
//               по умолчанию); parts.blushFace — { happyEyes, blushes };
//   female — женская фигура: длинные волосы, широкие бёдра, узкая талия
//            и мягкая округлая грудь в стиле классической Лары Крофт.
//
// Возвращает { group, parts }:
//   group — добавлять в сцену;
//   parts.head — группа головы (вращается для оглядывания);
//   parts.arms / parts.legs — pivot-массивы [левая, правая];
//   parts.eyes / parts.pupils — обычные глаза и зрачки;
//   parts.pockets — pivot-группы карманов (если pockets: true);
//   parts.blushFace — { happyEyes, blushes } (если blushFace: true).
export function createHumanoid({
  bodyColor,
  skinColor = 0xf2c99b,
  scale = 1,
  outfit = null,
  belly = false,
  pockets = false,
  female = false,
  blushFace: blushFaceOpt = false,
}) {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.65, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x35322e, roughness: 0.8 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.4 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a92a, roughness: 0.3, metalness: 0.7 });

  // Торс
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.72, 6, 16), bodyMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  if (belly) torso.scale.set(1.5, 1, 1.1);
  group.add(torso);

  // Выступающее пузо под футболкой
  if (belly) {
    const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), bodyMat);
    bellyMesh.position.set(0, 0.98, 0.3);
    bellyMesh.scale.set(1.1, 0.95, 0.85);
    bellyMesh.castShadow = true;
    group.add(bellyMesh);
  }

  // Голова + глаза (единой группой, чтобы можно было «крутить головой»)
  const head = new THREE.Group();
  head.position.y = 2.02;

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), skinMat);
  skull.castShadow = true;
  head.add(skull);

  const eyes = [];
  const pupils = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), whiteMat);
    eye.position.set(0.13 * side, 0.06, 0.27);
    head.add(eye);
    eyes.push(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), darkMat);
    pupil.position.set(0.13 * side, 0.06, 0.335);
    head.add(pupil);
    pupils.push(pupil);
  }
  group.add(head);

  // --- «Смущённое» лицо для headpat (blushFace) ---
  // Глаза-стрелочки > < и румянец на щеках; по умолчанию скрыты, обычный
  // взгляд — parts.eyes / parts.pupils. Переключает анимация в npc.js.
  let blushFace = null;
  if (blushFaceOpt) {
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xef9a9a, roughness: 0.8 });
    const happyEyes = [];
    const blushes = [];
    for (const side of [-1, 1]) {
      // стрелочка > (левый глаз) / < (правый): две планки под ±45°
      const happy = new THREE.Group();
      happy.position.set(0.13 * side, 0.06, 0.33);
      const segGeo = new THREE.BoxGeometry(0.11, 0.026, 0.02);
      const segA = new THREE.Mesh(segGeo, darkMat);
      segA.position.set(0.0075 * side, 0.025, 0);
      segA.rotation.z = side * Math.PI / 4;
      const segB = new THREE.Mesh(segGeo, darkMat);
      segB.position.set(0.0075 * side, -0.025, 0);
      segB.rotation.z = -side * Math.PI / 4;
      happy.add(segA, segB);
      happy.visible = false;
      head.add(happy);
      happyEyes.push(happy);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), cheekMat);
      cheek.position.set(0.2 * side, -0.06, 0.27);
      cheek.scale.set(1.2, 0.7, 0.5);
      cheek.visible = false;
      head.add(cheek);
      blushes.push(cheek);
    }
    blushFace = { happyEyes, blushes };
  }

  // --- Женская фигура: узкая талия, бёдра, грудь-«треугольник», длинные волосы ---
  // partsChest — меш груди (только у female): наружу для отдельной анимации
  let partsChest = null;
  if (female) {
    // Торс уже в плечах и талии — женский силуэт
    torso.scale.set(0.9, 1, 0.88);

    // Бёдра — шире талии
    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 14), bodyMat);
    hips.position.set(0, 0.74, 0);
    hips.scale.set(1.4, 0.8, 1.05);
    hips.castShadow = true;
    group.add(hips);

    // Грудь: единая угловатая призма на всю ширину торса — силуэт как у
    // exagerированной модели Лары Крофт из классических Tomb Raider:
    // слева-справа занимает всю ширину корпуса, сужение только сверху и
    // снизу (к переднему ребру), вершина направлена вперёд. Крепится к
    // торсу — повторяет его наклон в Bonk.
    const chestGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.7, 3);
    chestGeo.rotateZ(Math.PI / 2); // ось вдоль торса (X), вершина треугольника — вперёд (+Z)
    const chest = new THREE.Mesh(chestGeo, bodyMat);
    chest.position.set(0, 0.25, 0.32); // координаты торса: верх клина у низа головы, вершина вперёд
    chest.castShadow = true;
    torso.add(chest);
    partsChest = chest; // отдаём наружу для отдельной анимации (см. player.js)

    // Волосы: затылок-шапочка, уложенная назад, длинные пряди до спины
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.9 });

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.365, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    hairCap.rotation.x = -0.38; // линия роста выше бровей, затылок закрыт
    hairCap.position.set(0, 0.02, -0.02);
    hairCap.castShadow = true;
    head.add(hairCap);

    const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.5, 4, 12), hairMat);
    backHair.position.set(0, -0.4, -0.24); // падает на спину до середины
    backHair.scale.set(1.1, 1, 0.58);
    backHair.castShadow = true;
    head.add(backHair);

    // Пряди у щёк — обрамляют лицо
    for (const side of [-1, 1]) {
      const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 4, 8), hairMat);
      strand.position.set(0.31 * side, -0.22, 0.1);
      strand.rotation.z = -0.12 * side;
      head.add(strand);
    }
  }

  // Руки на pivot-ах у плеч (при пузе плечи шире)
  const armGeo = new THREE.CapsuleGeometry(0.11, 0.5, 4, 10);
  const armX = belly ? 0.68 : 0.55;
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(armX * side, 1.5, 0);
    const arm = new THREE.Mesh(armGeo, bodyMat);
    arm.position.y = -0.32;
    arm.castShadow = true;
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }

  // Ножки на pivot-ах у бёдер
  const legGeo = new THREE.CapsuleGeometry(0.13, 0.42, 4, 10);
  const legs = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.2 * side, 0.72, 0);
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.y = -0.3;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  // --- Костюмы и головные уборы ---
  if (outfit === 'suit') {
    // Белая рубашка, лацканы пиджака и галстук
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 0.05), whiteMat);
    shirt.position.set(0, 1.28, 0.41);
    group.add(shirt);

    const lapelMat = new THREE.MeshStandardMaterial({ color: 0x1c2438, roughness: 0.6 });
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.05), lapelMat);
      lapel.position.set(0.17 * side, 1.3, 0.42);
      lapel.rotation.z = -0.22 * side;
      group.add(lapel);
    }

    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.36, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x8f2430, roughness: 0.5 })
    );
    tie.position.set(0, 1.2, 0.44);
    group.add(tie);
  }

  if (outfit === 'police') {
    // Светая рубашка, галстук, нагрудный знак и фуражка
    const shirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.5, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xa9c3e2, roughness: 0.6 })
    );
    shirt.position.set(0, 1.3, 0.41);
    group.add(shirt);

    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.05), darkMat);
    tie.position.set(0, 1.24, 0.44);
    group.add(tie);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.04), goldMat);
    badge.position.set(0.22, 1.44, 0.42);
    group.add(badge);

    const cap = new THREE.Group();
    cap.position.y = 0.24;
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.37, 0.16, 20), darkMat);
    capTop.position.y = 0.08;
    capTop.castShadow = true;
    cap.add(capTop);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 0.05, 20), goldMat);
    band.position.y = 0.015;
    cap.add(band);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 20), darkMat);
    brim.position.set(0, -0.015, 0.24);
    brim.scale.z = 1.35;
    cap.add(brim);
    const capBadge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), goldMat);
    capBadge.position.set(0, 0.1, 0.33);
    cap.add(capBadge);
    head.add(cap);
  }

  if (outfit === 'taxi') {
    // Чёрный воротник, бейдж водителя и ремень
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 10, 24), darkMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.74;
    group.add(collar);

    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.04), whiteMat);
    tag.position.set(0.2, 1.4, 0.42);
    group.add(tag);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 10, 28), darkMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.82;
    group.add(belt);
  }

  if (outfit === 'helmet') {
    // Велосипедный шлем: полусферическая раковина с ободком
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xd8433a, roughness: 0.35 });
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.44, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      helmetMat
    );
    shell.position.y = 0.06;
    shell.castShadow = true;
    head.add(shell);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.04, 10, 28), darkMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.06 + 0.44 * Math.cos(Math.PI * 0.45);
    head.add(rim);
  }

  // --- Белые карманы у пояса (выворачиваются наизнанку) ---
  // Референс: в покое карманы свёрнуты и невидимы; при выворачивании раскрываются
  // у пояса белым треугольным мешком (раскрытый конус), отворот смотрит
  // наружу-вверх к кисти. Группа кармана — pivot у точки пояса сбоку торса:
  // scale = степень выворачивания (0 — свёрнут, скрыт), rotation.z — залом/покачка.
  const pocketFlaps = [];
  if (pockets) {
    const pocketMat = new THREE.MeshStandardMaterial({
      color: 0xf3efe4,
      roughness: 0.75,
      side: THREE.DoubleSide, // подкладка видна с обеих сторон конуса
    });
    const bagGeo = new THREE.ConeGeometry(0.26, 0.6, 10, 1, true);
    bagGeo.translate(0, -0.3, 0); // вершина конуса в начале координат группы

    for (const side of [-1, 1]) {
      const pocket = new THREE.Group();
      pocket.position.set(0.46 * side, -0.26, 0); // уровень пояса, координаты торса
      pocket.userData.side = side;

      const bag = new THREE.Mesh(bagGeo, pocketMat);
      bag.rotation.z = side * Math.PI * 0.75; // раскрыв наружу-вверх под 45°
      bag.scale.z = 0.8; // мешок слегка сплюснут поперёк
      bag.castShadow = true;
      pocket.add(bag);

      pocket.visible = false; // в покое свёрнут и невидим
      torso.add(pocket);
      pocketFlaps.push(pocket);
    }
  }

  group.scale.setScalar(scale);

  return {
    group,
    parts: { torso, head, arms, legs, eyes, pupils, chest: partsChest, pockets: pocketFlaps, blushFace },
  };
}

// Табличка с именем над головой (sprite из canvas-текстуры).
export function createNameSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Полупрозрачная подложка со скруглёнными углами
  ctx.fillStyle = 'rgba(18, 14, 10, 0.72)';
  ctx.beginPath();
  ctx.roundRect(56, 16, 400, 96, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 217, 138, 0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = 'bold 52px system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText(text, 256, 66);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true })
  );
  sprite.scale.set(3.2, 0.8, 1);
  sprite.position.y = 2.9;
  return sprite;
}