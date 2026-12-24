import * as THREE from 'three';

// Временная «гладящая рука» для headpat (кот и Макс): появляется над головой
// цели, хлопает по ней пару раз и исчезает. Рука не привязана ни к одному
// персонажу — живёт в сцене отдельно и каждый кадр следует за целью
// (по горизонтали и развороту), поэтому остаётся над головой даже если
// цель ушла или подпрыгнула.

const T_DESCEND = 0.3; // опускание к голове
const T_PAT = 0.8; // покачивание «хлоп-хлоп»
const T_LEAVE = 0.4; // подъём и исчезновение
const DURATION = T_DESCEND + T_PAT + T_LEAVE;
const HOVER = 0.9; // с какой высоты рука опускается

// Кисть из примитивов: ладонь-сплюснутый шар, четыре пальца вперёд-вниз
// и большой палец сбоку — как на референсе headpat
function makeHand() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd8b090, roughness: 0.65 });

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin);
  palm.scale.set(1.15, 0.7, 1.25);
  palm.castShadow = true;
  g.add(palm);

  // пальцы: ось капсулы развёрнута вперёд-вниз (rotation.x ≈ 125°),
  // задний срез уходит в ладонь
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.15, 4, 8), skin);
    finger.position.set(-0.085 + i * 0.057, -0.01, 0.17);
    finger.rotation.x = 2.18;
    finger.castShadow = true;
    g.add(finger);
  }

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.11, 4, 8), skin);
  thumb.position.set(0.14, -0.02, 0.05);
  thumb.rotation.set(1.9, 0, -0.6);
  thumb.castShadow = true;
  g.add(thumb);

  g.scale.setScalar(1.25);
  return g;
}

export class PatHand {
  constructor(scene) {
    this.scene = scene;
    this.active = null; // { group, target, headY, headZOff, t } | null
  }

  // Показать руку над головой цели (group): headY — высота ладони в момент
  // хлопа, headZOff — смещение вперёд вдоль взгляда цели (у кота голова
  // вынесена вперёд от центра тела, у людей голова посередине)
  spawn(targetGroup, headY, headZOff = 0) {
    if (this.active) this.scene.remove(this.active.group);
    const group = makeHand();
    this._place(group, targetGroup, headY, headZOff, HOVER);
    this.scene.add(group);
    this.active = { group, target: targetGroup, headY, headZOff, t: 0 };
  }

  // Позиция руки над (возможно смещённой вперёд) головой цели
  _place(group, target, headY, headZOff, extraY) {
    const yaw = target.rotation.y;
    group.position.set(
      target.position.x + Math.sin(yaw) * headZOff,
      headY + target.position.y + extraY,
      target.position.z + Math.cos(yaw) * headZOff
    );
  }

  update(dt) {
    const h = this.active;
    if (!h) return;
    h.t += dt;
    const t = h.t;
    const g = h.group;
    // следуем за целью по горизонтали и развороту
    this._place(g, h.target, h.headY, h.headZOff, 0);
    g.rotation.y = h.target.rotation.y;

    const baseY = g.position.y; // голова цели + смещение
    if (t < T_DESCEND) {
      const k = t / T_DESCEND;
      g.position.y = baseY + HOVER * (1 - k) * (1 - k); // мягкое приземление
      g.rotation.z = 0;
    } else if (t < T_DESCEND + T_PAT) {
      const pt = t - T_DESCEND;
      g.position.y = baseY + Math.sin(pt * 16) * 0.06; // хлопанье по голове
      g.rotation.z = Math.sin(pt * 16) * 0.06;
    } else if (t < DURATION) {
      const k = (t - T_DESCEND - T_PAT) / T_LEAVE;
      g.position.y = baseY + HOVER * k * k; // удаляется всё быстрее
      g.rotation.z = 0;
    } else {
      this.scene.remove(g);
      this.active = null;
    }
  }
}
