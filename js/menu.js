import * as THREE from 'three';
import { MENU, NPCS, PLAYER } from './config.js';
import { createHumanoid } from './character.js';
import { makePhone } from './npc.js';
import { openLeadersWindow, openSoundWindow } from './ui.js';
import { sound } from './sound.js';

// Главное меню. Слева — 3D-анимация: вид на жёлтое такси спереди ВЕЧЕРОМ.
// За рулём Германикус, на переднем пассажирском Светланикус (достаёт телефон
// и смотрит в экран), сзади Макс (периодически пьёт вино) и Кабан (высовывает
// руку с бутылкой в окно и выбрасывает её) — без ников. Машина слегка ходит
// вверх-вниз и «плавает» влево-вправо, разметка дороги течёт назад (иллюзия
// движения), фары слегка моргают. На фоне по дороге проезжают Фил на
// моноколесе и Серега на велосипеде. Головы пассажиров изредка слегка
// поворачиваются. Справа — панель меню (кнопки; список лидеров открывается
// отдельным окном — общий оверлей в ui.js), сверху — название (#mm-title).

const EASE = (k) => k * k * (3 - 2 * k); // плавное ускорение/торможение

// Временные векторы/кватернионы для прицеливания руки Макса (без аллокаций в кадре)
const _down = new THREE.Vector3(0, -1, 0);
const _up = new THREE.Vector3(0, 1, 0);
const _mvMouth = new THREE.Vector3();
const _mvShoulder = new THREE.Vector3();
const _mvDir = new THREE.Vector3();
const _mvHand = new THREE.Vector3();
const _mvLocal = new THREE.Vector3();
const _mvNeck = new THREE.Vector3();
const _qAimArm = new THREE.Quaternion();
const _qAimBottle = new THREE.Quaternion();
const _qRest = new THREE.Quaternion();
const _qArmWorld = new THREE.Quaternion();

export class MainMenu {
  constructor({ onStart }) {
    // --- Сцена: вечер — тёмно-синее небо, туман, низкое тёплое солнце ---
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2b3452);
    this.scene.fog = new THREE.Fog(0x333d5e, 24, 60);

    this.scene.add(new THREE.HemisphereLight(0x51628f, 0x2e3a26, 0.9));
    const sun = new THREE.DirectionalLight(0xffa066, 2.1); // закатное солнце
    sun.position.set(6, 5.5, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -9;
    sun.shadow.camera.right = 9;
    sun.shadow.camera.top = 9;
    sun.shadow.camera.bottom = -9;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 40;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // --- Земля: газон и дорога (такси едет вдоль Z, фронтом к камере) ---
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 60),
      new THREE.MeshStandardMaterial({ color: 0x44683a, roughness: 1 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 60),
      new THREE.MeshStandardMaterial({ color: 0x33333b, roughness: 0.95 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    road.receiveShadow = true;
    this.scene.add(road);

    // Прерывистая осевая линия разметки: течёт назад — иллюзия движения
    this.dashes = [];
    const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 1.8);
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xb9b9a8, roughness: 0.8 });
    for (let z = -28; z <= 28; z += 4) {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.position.set(0, 0.03, z);
      this.dashes.push(dash);
      this.scene.add(dash);
    }

    // --- Такси с пассажирами (пассажиры — дети группы машины, качаются вместе с ней) ---
    const taxi = buildTaxi();
    this.car = taxi.group;
    this.heads = taxi.heads; // состояния голов: повороты + наклон (телефон/вино)
    this.lightMat = taxi.lightMat; // материал фар — слегка моргает
    this.headlightGlow = taxi.headlightGlow; // точечный свет фар
    this.maxState = taxi.max; // анимация Макса с бокалом вина
    this.kabanState = taxi.kaban; // анимация Кабана с бутылкой в окне
    this.svetaState = taxi.sveta; // анимация Светланикус с телефоном
    this.driverState = taxi.driver; // анимация: Германикус крутит руль
    this.scene.add(this.car);

    // --- Фон: Фил на моноколесе и Серега на велосипеде ---
    this.riders = buildRiders(this.scene);

    // Бутылки Кабана в полёте (выброшенные из окна)
    this.flights = [];

    // --- Камера: неподвижная, перед такси ---
    this.camera = new THREE.PerspectiveCamera(
      MENU.fov,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    this.camera.position.set(...MENU.camPos);
    this.camera.lookAt(...MENU.camLook);

    this.time = 0;
    this.active = true;

    // --- DOM: кнопка «Старт» и «Список лидеров» (отдельное окно) ---
    this.root = document.getElementById('main-menu');
    document.getElementById('btn-start').addEventListener('click', () => {
      if (this.active) onStart();
    });
    document.getElementById('btn-mm-leaders').addEventListener('click', () => {
      if (this.active) openLeadersWindow();
    });

    // --- Кнопка «Звук»: окно с слайдерами общее для меню и паузы (ui.js) ---
    document.getElementById('btn-mm-sound').addEventListener('click', () => {
      if (this.active) openSoundWindow();
    });

    // Стартовое окошко «Go» (go-overlay): до нажатия главное меню скрыто.
    // sound.unlock() — СТРОГО ПЕРВОЙ операцией и синхронно внутри жеста клика:
    // на мобильных AudioContext.resume() должен вызываться прямо в обработчике
    // жеста (до await/setTimeout/анимаций и переключения экранов). Дальше —
    // обычная логика: скрыть окошко, показать меню; намерение мотора
    // (setEngine(true) в main.js) применит _applyIntents() в sound.js.
    const goOverlay = document.getElementById('go-overlay');
    document.getElementById('btn-go').addEventListener('click', () => {
      sound.unlock(); // 1) строго первой, синхронно
      goOverlay.classList.remove('visible'); // 2) затем существующая логика
      this.show();
    });
    document.body.classList.add('menu-open'); // HUD скрыт, пока открыт сплэш
  }

  show() {
    this.active = true;
    this.root.classList.add('visible');
    document.body.classList.add('menu-open'); // HUD прячется через CSS
  }

  hide() {
    this.active = false;
    this.root.classList.remove('visible');
    document.body.classList.remove('menu-open');
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // Один кадр анимации меню: покачивание/плавание машины, дорога, фары,
  // головы, бутылки, телефон и всадники на фоне
  update(dt) {
    this.time += dt;
    const t = this.time;

    // «Подвеска»: вверх-вниз + лёгкое плавание влево-вправо («машину ведёт»)
    this.car.position.y = Math.sin(t * MENU.bobSpeed) * MENU.bobAmp;
    this.car.position.x = Math.sin(t * MENU.swaySpeed) * MENU.swayAmp;
    this.car.rotation.x = Math.sin(t * MENU.bobSpeed * 0.63 + 1.3) * MENU.rockAmp;
    this.car.rotation.z = -Math.sin(t * MENU.swaySpeed) * MENU.swayAmp * 0.13;
    this.car.rotation.y = Math.sin(t * MENU.swaySpeed * 0.6 + 1.0) * 0.03;

    // Разметка дороги течёт назад — иллюзия, что такси едет вперёд
    for (const d of this.dashes) {
      d.position.z -= MENU.roadSpeed * dt;
      if (d.position.z < -28) d.position.z += 56;
    }

    // Фары слегка моргают (emissive-пульс + точечный свет)
    const blink =
      0.5 + 0.5 * Math.sin(t * 5.3) * (0.6 + 0.4 * Math.sin(t * 13.7 + 2.1));
    this.lightMat.emissiveIntensity = 0.5 + 0.35 * blink;
    for (const l of this.headlightGlow) l.intensity = 1.0 + 1.5 * blink;

    // Головы: изредка поворачиваются + наклон вниз/вверх (телефон, вино)
    for (const h of this.heads) {
      h.t += dt;
      if (h.t >= h.next) {
        h.t = 0;
        h.next =
          MENU.headTurnEvery[0] +
          Math.random() * (MENU.headTurnEvery[1] - MENU.headTurnEvery[0]);
        h.target =
          Math.random() < MENU.headTurnChance
            ? (Math.random() < 0.5 ? -1 : 1) *
              (MENU.headTurnRange[0] +
                Math.random() * (MENU.headTurnRange[1] - MENU.headTurnRange[0]))
            : (Math.random() - 0.5) * 0.12; // обычно — вернуть почти прямо
      }
      h.head.rotation.y += (h.target - h.head.rotation.y) * Math.min(1, dt * 3.5);
      h.head.rotation.x += ((h.lookX ?? 0) - h.head.rotation.x) * Math.min(1, dt * 4);
    }

    this._animateMax(dt);
    this._animateKaban(dt);
    this._animateSveta(dt);
    this._animateDriver(dt);
    this._animateRiders(dt);
    this._animateFlights(dt);
  }

  // Макс периодически поднимает бутылку вина к лицу и отхлёбывает.
  // Рука и бутылка наводятся кватернионами прямо на рот (не эйлеры) —
  // кисть гарантированно у рта, горлышко направлено в рот, что бы ни
  // было с масштабами/позициями сиденья
  _animateMax(dt) {
    const m = this.maxState;
    m.t += dt;
    if (m.phase === 'wait') {
      if (m.t >= m.next) {
        m.phase = 'raise';
        m.t = 0;
      }
    } else if (m.phase === 'raise') {
      const k = Math.min(1, m.t / 0.7);
      this._poseMaxArm(EASE(k), 0);
      m.head.lookX = -0.15 * EASE(k); // голова чуть откинута
      if (k >= 1) {
        m.phase = 'drink';
        m.t = 0;
      }
    } else if (m.phase === 'drink') {
      // «глуп-глуп»: кисть слегка ходит вдоль линии «плечо→рот»
      this._poseMaxArm(1, Math.sin(m.t * 8) * 0.045);
      m.head.lookX = -0.15;
      if (m.t >= 1.6) {
        m.phase = 'lower';
        m.t = 0;
      }
    } else if (m.phase === 'lower') {
      const k = 1 - Math.min(1, m.t / 0.7);
      this._poseMaxArm(EASE(k), 0);
      m.head.lookX = -0.15 * EASE(k);
      if (k <= 0) {
        m.phase = 'wait';
        m.t = 0;
        m.next = 5 + Math.random() * 7;
      }
    }
  }

  // Поза Макса с бутылкой у рта: w=0 — рука опущена, w=1 — кисть у рта.
  // wobble — дополнительное смещение кисти вдоль луча «плечо→рот» (глотки)
  _poseMaxArm(w, wobble) {
    const m = this.maxState;
    const arm = m.arm;
    const bottle = m.bottle;
    const head = m.head.head;
    head.updateWorldMatrix(true, false);
    arm.updateWorldMatrix(true, false);

    // Точка рта: локальные координаты головы (масштаб 0.5 учтён матрицей)
    _mvMouth.set(0, -0.08, 0.34).applyMatrix4(head.matrixWorld);
    _mvShoulder.setFromMatrixPosition(arm.matrixWorld);
    // Точка захвата: кисть держит бутылку ниже и перед рта (чуть к центру —
    // правой рукой); горлышко при этом смотрит вверх-назад, прямо в губы
    _mvHand.copy(_mvMouth);
    _mvHand.x += 0.02;
    _mvHand.y -= 0.16;
    _mvHand.z += 0.12;
    // Рука прямая: кисть (крепление бутылки) всегда на ~0.5 от плеча —
    // ставим её на луче «плечо→запах рта» на этом расстоянии
    _mvDir.copy(_mvHand).sub(_mvShoulder).normalize();
    _mvHand.copy(_mvShoulder).addScaledVector(_mvDir, 0.504 + wobble * 0.5);

    // Наводка руки: от «опущена» (тождественный) к «кисть в точке _mvHand»
    _mvLocal.copy(_mvHand);
    arm.parent.worldToLocal(_mvLocal);
    _mvLocal.sub(arm.position).normalize();
    _qAimArm.setFromUnitVectors(_down, _mvLocal);
    arm.quaternion.slerpQuaternions(_qRest.identity(), _qAimArm, w);

    // Бутылка: горлышко (+Y бутылки) смотрит из крепления в рот
    bottle.updateWorldMatrix(true, false);
    _mvNeck.setFromMatrixPosition(bottle.matrixWorld);
    _mvNeck.copy(_mvMouth).sub(_mvNeck).normalize();
    _qAimBottle.setFromUnitVectors(_up, _mvNeck);
    arm.getWorldQuaternion(_qArmWorld).invert();
    _qAimBottle.premultiply(_qArmWorld);
    bottle.quaternion.slerpQuaternions(_qRest.identity(), _qAimBottle, w);
  }

  // Кабан высовывает руку с бутылкой в окно и выбрасывает её
  _animateKaban(dt) {
    const k = this.kabanState;
    k.t += dt;
    if (k.phase === 'wait') {
      // рука с бутылкой приподнята у окна (видна сквозь стекло)
      if (k.t >= k.next) {
        k.phase = 'out';
        k.t = 0;
      }
    } else if (k.phase === 'out') {
      const e = Math.min(1, k.t / 0.6);
      k.arm.rotation.z = 1.5 * EASE(e); // рука наружу через стекло
      if (e >= 1) {
        k.phase = 'hold';
        k.t = 0;
      }
    } else if (k.phase === 'hold') {
      if (k.t >= 0.5) {
        k.phase = 'throw';
        k.t = 0;
        k.released = false;
      }
    } else if (k.phase === 'throw') {
      if (k.t < 0.22) {
        // замах назад
        k.arm.rotation.z = 1.5 - 0.65 * EASE(k.t / 0.22);
      } else {
        // резкий выброс вперёд
        const e = Math.min(1, (k.t - 0.22) / 0.18);
        k.arm.rotation.z = 0.85 + 1.2 * e * e;
        if (!k.released) {
          k.released = true;
          this._releaseBottle();
        }
        if (e >= 1 && k.t >= 0.5) {
          k.phase = 'return';
          k.t = 0;
        }
      }
    } else if (k.phase === 'return') {
      const e = Math.min(1, k.t / 0.6);
      k.arm.rotation.z = 2.05 * (1 - EASE(e));
      if (e >= 1) {
        // бутылка «из кармана» снова в руке
        k.arm.add(k.bottle);
        k.bottle.position.set(0, -0.5, 0.06);
        k.bottle.rotation.set(0, 0.5, 0);
        k.bottle.visible = true;
        k.phase = 'wait';
        k.t = 0;
        k.next = 5 + Math.random() * 6;
      }
    }
  }

  // Отпускает бутылку из руки Кабана: она летит по параболе мимо дороги
  _releaseBottle() {
    const b = this.kabanState.bottle;
    this.scene.attach(b); // координаты мира — полёт независим от машины
    const pos = new THREE.Vector3();
    b.getWorldPosition(pos);
    b.position.copy(pos);
    b.rotation.set(0, 0, 0);
    this.flights.push({
      mesh: b,
      vel: new THREE.Vector3(
        2.6 + Math.random() * 1.2, // наружу, через окно
        2.4 + Math.random() * 0.8,
        (Math.random() - 0.5) * 1.6
      ),
      spin: 5 + Math.random() * 4,
      restT: 0,
      landed: false,
    });
  }

  // Полёт брошенных бутылок: парабола, приземление, исчезновение
  _animateFlights(dt) {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      if (!f.landed) {
        f.vel.y -= 12 * dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        f.mesh.rotation.z -= f.spin * dt;
        f.mesh.rotation.x -= f.spin * 0.6 * dt;
        if (f.mesh.position.y <= 0.06) {
          f.mesh.position.y = 0.06;
          f.landed = true;
        }
      } else {
        f.restT += dt;
        if (f.restT > 1.2) {
          f.mesh.visible = false; // пока не вернётся в руку Кабана
          this.flights.splice(i, 1);
        }
      }
    }
  }

  // Светланикус периодически достаёт телефон и смотрит в экран
  _animateSveta(dt) {
    const s = this.svetaState;
    s.t += dt;
    if (s.phase === 'wait') {
      if (s.t >= s.next) {
        s.phase = 'take';
        s.t = 0;
        s.phone.visible = true;
      }
    } else if (s.phase === 'take') {
      const e = Math.min(1, s.t / 0.5);
      s.arm.rotation.x = -0.7 * EASE(e); // кисть с телефоном перед грудью
      s.head.lookX = 0.42 * EASE(e); // смотрит вниз, в экран
      if (e >= 1) {
        s.phase = 'look';
        s.t = 0;
      }
    } else if (s.phase === 'look') {
      // экран «оживает»: телефон слегка покачивается
      s.arm.rotation.x = -0.7 + Math.sin(s.t * 2.2) * 0.04;
      s.head.lookX = 0.42;
      if (s.t >= s.dwell) {
        s.phase = 'put';
        s.t = 0;
      }
    } else if (s.phase === 'put') {
      const e = 1 - Math.min(1, s.t / 0.5);
      s.arm.rotation.x = -0.7 * EASE(e);
      s.head.lookX = 0.42 * EASE(e);
      if (e <= 0) {
        s.phone.visible = false;
        s.phase = 'wait';
        s.t = 0;
        s.next = 4 + Math.random() * 6;
      }
    }
  }

  // Германикус периодически крутит руль: обод со спицами поворачивается,
  // руки водителя следует за поворотом. Схема: поворот туда (0.5 с) →
  // подержать → вернуть обратно → пауза
  _animateDriver(dt) {
    const d = this.driverState;
    d.t += dt;
    const MAX = 2.0; // максимальный угол поворота руля, рад
    if (d.phase === 'wait') {
      if (d.angle !== 0) d.angle += (0 - d.angle) * Math.min(1, dt * 5);
      if (d.t >= d.next) {
        d.phase = 'turn';
        d.t = 0;
        d.dir = Math.random() < 0.5 ? -1 : 1;
        d.hold = 0.7 + Math.random() * 0.9;
      }
    } else {
      const TURN = 0.5;
      if (d.t < TURN) {
        d.angle = d.dir * MAX * EASE(d.t / TURN);
      } else if (d.t < TURN + d.hold) {
        d.angle = d.dir * MAX;
      } else if (d.t < TURN * 2 + d.hold) {
        d.angle = d.dir * MAX * (1 - EASE((d.t - TURN - d.hold) / TURN));
      } else {
        d.phase = 'wait';
        d.t = 0;
        d.angle = 0;
        d.next = 2.5 + Math.random() * 4;
      }
    }
    d.wheel.rotation.z = d.angle;
    // Руки у обода: слегка «едут» за поворотом (вдоль обода)
    d.armL.rotation.z = 0.3 * d.angle;
    d.armR.rotation.z = 0.3 * d.angle;
  }

  // Фил и Серега едут фоном: педали крутятся, ноги «жмут», колёса вращаются
  _animateRiders(dt) {
    const t = this.time;
    for (const r of this.riders) {
      r.z += r.dir * r.speed * dt;
      if (r.dir > 0 && r.z > r.zMax) r.z = r.zMin; // петля вдоль дороги
      if (r.dir < 0 && r.z < r.zMin) r.z = r.zMax;
      r.rig.position.z = r.z;

      r.theta += (r.speed / r.wheelR) * dt; // каданс педалей
      r.crank.rotation.x = r.theta;
      for (const p of r.pedals) p.rotation.x = -r.theta; // педали всегда горизонтальны
      r.legs[0].rotation.x = Math.sin(r.theta) * 0.45;
      r.legs[1].rotation.x = Math.sin(r.theta + Math.PI) * 0.45;
      r.body.position.y = r.baseY + Math.sin(r.theta * 2) * 0.015;

      if (r.wobble) r.rig.rotation.z = Math.sin(t * 3.1) * 0.05; // моноколесо шатается
    }
  }
}

// ---------------- Фон: всадники ----------------
// Фил (велошлем) на моноколесе и Серега (форма) на велосипеде едут колонной
// по левой полосе к камере (одинаковая скорость — дистанция сохраняется).
function buildRiders(scene) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x26262b, roughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9aa2, roughness: 0.35, metalness: 0.6 });

  // Общая мелочь: колесо-диск, crank с педалями (pedals counter-rotate)
  const makeWheel = (r, thick) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, thick, 20), dark);
    w.rotation.z = Math.PI / 2;
    return w;
  };
  const makeCrank = (y, armR, xOff) => {
    const crank = new THREE.Group();
    crank.position.set(0, y, 0);
    const pedals = [];
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, armR * 1.4, 0.035), metal);
      bar.position.set(sx * xOff, sx * armR * 0.5, 0);
      crank.add(bar);
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.16), dark);
      pedal.position.set(sx * (xOff + 0.05), sx * armR, 0);
      crank.add(pedal);
      pedals.push(pedal);
    }
    return { crank, pedals };
  };

  // --- Фил на моноколесе ---
  const philRig = new THREE.Group();
  const uniWheel = makeWheel(0.4, 0.1);
  uniWheel.position.y = 0.4;
  const uniRim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 8, 24), metal);
  uniRim.rotation.y = Math.PI / 2;
  uniRim.position.y = 0.4;
  const uniPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.07), metal);
  uniPost.position.y = 0.68;
  const uniSeat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.38), dark);
  uniSeat.position.y = 1.0;
  const uniCrank = makeCrank(0.4, 0.18, 0.12);
  philRig.add(uniWheel, uniRim, uniPost, uniSeat, uniCrank.crank);

  const phil = createHumanoid({ bodyColor: NPCS[3].color, outfit: 'helmet', scale: 0.8 });
  phil.group.position.y = 0.46; // бёдра на уровне сиденья
  phil.parts.arms[0].rotation.z = -1.0; // руки в стороны — баланс на моноколесе
  phil.parts.arms[1].rotation.z = 1.0;
  philRig.add(phil.group);
  philRig.position.set(-3.1, 0, -14);
  // Вечером всадников не видно в темноте — свой тёплый светачок на колесе
  // (как фара на велосипеде): слегка подсвечивает всадника и дорогу под ним.
  const philLamp = new THREE.PointLight(0xffe6b8, 1.6, 4.5, 2);
  philLamp.position.set(0, 0.9, 0.3);
  philRig.add(philLamp);
  scene.add(philRig);

  // --- Серега на велосипеде (едет по той же левой полосе, что и Фил,
  // в том же направлении — колонной позади него) ---
  const seregaRig = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x333a52, roughness: 0.5, metalness: 0.3 });
  const fw = makeWheel(0.36, 0.08);
  fw.position.set(0, 0.36, 0.62);
  const rw = makeWheel(0.36, 0.08);
  rw.position.set(0, 0.36, -0.62);
  const topTube = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.0), frameMat);
  topTube.position.set(0, 0.78, -0.05);
  const seatTube = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.05), frameMat);
  seatTube.position.set(0, 0.6, -0.25);
  const downTube = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.75), frameMat);
  downTube.position.set(0, 0.6, 0.18);
  downTube.rotation.x = -0.7;
  const fork = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.04), frameMat);
  fork.position.set(0, 0.55, 0.55);
  fork.rotation.x = 0.12;
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.045), metal);
  bars.position.set(0, 0.95, 0.55);
  const bikeSeat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.34), dark);
  bikeSeat.position.set(0, 1.0, -0.25);
  const bikeCrank = makeCrank(0.42, 0.17, 0.1);
  bikeCrank.crank.position.z = -0.02;
  seregaRig.add(fw, rw, topTube, seatTube, downTube, fork, bars, bikeSeat, bikeCrank.crank);

  const serega = createHumanoid({ bodyColor: NPCS[1].color, outfit: 'police', scale: 0.8 });
  serega.group.position.y = 0.44;
  serega.parts.arms[0].rotation.x = 0.55; // руки к рулю
  serega.parts.arms[1].rotation.x = 0.55;
  seregaRig.add(serega.group);
  seregaRig.position.set(-3.1, 0, 1);
  const seregaLamp = new THREE.PointLight(0xffe6b8, 1.6, 4.5, 2);
  seregaLamp.position.set(0, 0.9, 0.55);
  seregaRig.add(seregaLamp);
  scene.add(seregaRig);

  return [
    {
      rig: philRig,
      body: phil.group,
      baseY: 0.46,
      legs: phil.parts.legs,
      crank: uniCrank.crank,
      pedals: uniCrank.pedals,
      wheelR: 0.4,
      speed: 1.7,
      dir: 1, // к камере
      zMin: -20,
      zMax: 9,
      z: -14,
      theta: 0,
      wobble: true,
    },
    {
      rig: seregaRig,
      body: serega.group,
      baseY: 0.44,
      legs: serega.parts.legs,
      crank: bikeCrank.crank,
      pedals: bikeCrank.pedals,
      wheelR: 0.36,
      speed: 1.7, // как у Фила — всадники не догоняют друг друга
      dir: 1, // к камере (та же полоса, что и у Фила)
      zMin: -20,
      zMax: 9,
      z: 1,
      theta: 1.7,
      wobble: false,
    },
  ];
}

// ---------------- Такси с пассажирами ----------------
// Жёлтое такси спереди: низкий кузов (двери), прозрачная остеклённая часть
// со стойками, крыша с taxi-табличкой, колёса, фары (светятся вечером),
// bumper-ы. Пассажиры сидят внутри: их группы — дети группы машины.
// Возвращает { group, heads, lightMat, headlightGlow, max, kaban, sveta }.
function buildTaxi() {
  const L = 6.2; // длина (вдоль Z; фронт — к камере, +Z)
  const W = 3.0; // ширина (вдоль X)
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xf2c230,
    roughness: 0.4,
    metalness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xa8cfe0,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.24,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.7 });

  const add = (mesh) => {
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };

  // Нижний кузов (двери) — глухой: скрывает сидящих пассажиров по пояс
  const body = add(new THREE.Mesh(new THREE.BoxGeometry(W, 1.15, L), bodyMat));
  body.position.y = 0.575;

  // Остеклённая часть: 4 стойки по углам + прозрачная лента стёкол
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.83, 0.14), bodyMat));
      pillar.position.set(sx * (W / 2 - 0.07), 1.565, sz * (L / 2 - 1.3));
    }
  }
  const glass = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.84, L - 2.4), glassMat);
  glass.position.y = 1.56;
  g.add(glass);

  // Крыша и taxi-табличка
  const roof = add(new THREE.Mesh(new THREE.BoxGeometry(W + 0.05, 0.16, L - 1.7), bodyMat));
  roof.position.y = 2.06;
  const sign = add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.3, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xf5f0e0, roughness: 0.5 })
    )
  );
  sign.position.set(0, 2.29, 0);

  // Бамперы, фары, задние фонари, решётка радиатора
  for (const sz of [-1, 1]) {
    const bumper = add(new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.25, 0.2), trimMat));
    bumper.position.set(0, 0.35, sz * (L / 2 - 0.02));
  }
  // Фары вечером светятся (emissive слегка моргает в update)
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff3cf,
    emissive: 0xffe9b0,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xc03028,
    emissive: 0x771512,
    emissiveIntensity: 0.7,
    roughness: 0.4,
  });
  for (const sx of [-1, 1]) {
    const head = add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.08), lightMat));
    head.position.set(sx * 0.95, 0.85, L / 2 + 0.02);
    const tail = add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.08), tailMat));
    tail.position.set(sx * 0.95, 0.85, -L / 2 - 0.02);
  }
  // Тёплое свечение фар на дорогу (дети машины — качаются вместе с ней).
  // Свет вынесен вперёд от бампера, чтобы не пересвечивать собственный кузов.
  const headlightGlow = [];
  for (const sx of [-1, 1]) {
    const glow = new THREE.PointLight(0xffe0a0, 1.8, 7, 2);
    glow.position.set(sx * 0.95, 0.75, L / 2 + 0.8);
    g.add(glow);
    headlightGlow.push(glow);
  }
  const grille = add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.28, 0.06), darkMat));
  grille.position.set(0, 0.55, L / 2 + 0.02);

  // Зеркала заднего вида
  for (const sx of [-1, 1]) {
    const mirror = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), trimMat));
    mirror.position.set(sx * (W / 2 + 0.12), 1.5, L / 2 - 1.35);
  }

  // Колёса
  const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 18);
  for (const [wx, wz] of [
    [-(W / 2 - 0.14), -(L / 2 - 1.15)],
    [W / 2 - 0.14, -(L / 2 - 1.15)],
    [-(W / 2 - 0.14), L / 2 - 1.15],
    [W / 2 - 0.14, L / 2 - 1.15],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.5, wz);
    g.add(wheel);
  }

  // --- Пассажиры: сидят внутри, качаются вместе с машиной ---
  // Передний левый (за рулём) — Германикус; передний правый — Светланикус;
  // сзади: Макс (за Светланикусом) и Кабан (за Германикусом). Без ников.
  const seats = [
    { npc: NPCS[4], x: 0.85, z: 0.85, y: 0.72, hands: true },
    { npc: null, x: -0.85, z: 0.85, y: 0.72 }, // Светланикус
    { npc: NPCS[0], x: -0.85, z: -1.35, y: 0.78 }, // Макс
    { npc: NPCS[2], x: 0.85, z: -1.35, y: 0.78 }, // Кабан
  ];
  const heads = [];
  const people = [];
  for (const s of seats) {
    const opts = s.npc
      ? { bodyColor: s.npc.color, outfit: s.npc.outfit ?? null, belly: !!s.npc.belly }
      : { bodyColor: PLAYER.color, female: true }; // Светланикус
    const { group, parts } = createHumanoid({ ...opts, scale: 0.5 });
    group.position.set(s.x, s.y, s.z);
    g.add(group);
    if (s.hands) {
      // Германикус держит руль: руки вперёд
      parts.arms[0].rotation.x = -1.05;
      parts.arms[1].rotation.x = -1.05;
    }
    heads.push({
      head: parts.head,
      t: Math.random() * 2,
      next: 1 + Math.random() * 3,
      target: 0,
      lookX: 0,
    });
    people.push({ group, parts });
  }

  // Реквизит и состояния анимаций пассажиров
  // Макс: бутылка вина в правой руке (как телефон у игрового Макса);
  // крепление чуть выше кончика руки — кисть обхватывает корпус бутылки
  const maxBottle = makeWineBottle();
  maxBottle.position.set(0, -0.5, 0.06);
  people[2].parts.arms[1].add(maxBottle);
  const max = {
    arm: people[2].parts.arms[1],
    bottle: maxBottle,
    head: heads[2],
    phase: 'wait',
    t: 0,
    next: 2.5 + Math.random() * 3, // первый глоток — быстро, чтобы анимацию сразу было видно
  };

  // Кабан: бутылка в приподнятой руке у окна (+X сторона — к камере).
  // Рука с согнутым вверх локтевым углом держит бутылку на уровне окна,
  // чтобы её было видно сквозь стекло (в опущенной руке её скрывает кузов)
  const kabanBottle = makeWineBottle();
  kabanBottle.position.set(0, -0.5, 0.06);
  kabanBottle.rotation.x = 0.5; // компенсирует наклон руки — бутылка вертикальна
  people[3].parts.arms[1].add(kabanBottle);
  people[3].parts.arms[1].rotation.x = -0.5;
  const kaban = {
    arm: people[3].parts.arms[1],
    bottle: kabanBottle,
    phase: 'wait',
    t: 0,
    next: 4 + Math.random() * 4,
    released: false,
  };

  // Светланикус: телефон в руке (тот же, что у игрового Макса)
  const phone = makePhone();
  phone.scale.multiplyScalar(1.4); // в меню чуть крупнее — читается
  phone.position.set(0, -0.62, 0.08);
  people[1].parts.arms[1].add(phone);
  const sveta = {
    arm: people[1].parts.arms[1],
    phone,
    head: heads[1],
    phase: 'wait',
    t: 0,
    next: 1.5 + Math.random() * 2,
    dwell: 3 + Math.random() * 3,
  };

  // Спинки сидений (видны сквозь стёкла за спинами пассажиров)
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.9 });
  for (const [sx, sz] of [
    [0.85, 0.43],
    [-0.85, 0.43],
    [0.85, -1.77],
    [-0.85, -1.77],
  ]) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.8, 0.16), seatMat);
    back.position.set(sx, 1.2, sz);
    g.add(back);
  }

  // Руль перед Германикусом: обод + крестовина спиц (однородный обод при
  // вращении сливается сам с собой — спицы делают поворот заметным).
  // Наклон rotation.x=-0.5, вращение анимируется через rotation.z — это
  // ось самого колеса (порядок Эйлера XYZ: Z применяется до наклона)
  const wheelRim = new THREE.Group();
  wheelRim.position.set(0.85, 1.32, 1.18);
  wheelRim.rotation.x = -0.5;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 10, 24), darkMat);
  wheelRim.add(rim);
  for (let i = 0; i < 2; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.04), darkMat);
    spoke.rotation.z = (i * Math.PI) / 2;
    wheelRim.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), trimMat);
  hub.rotation.x = Math.PI / 2;
  wheelRim.add(hub);
  g.add(wheelRim);

  // Германикус (people[0], переднее левое место) периодически крутит руль
  const driver = {
    armL: people[0].parts.arms[0],
    armR: people[0].parts.arms[1],
    wheel: wheelRim,
    phase: 'wait',
    t: 0,
    next: 2 + Math.random() * 3,
    dir: 1, // направление поворота: -1 влево, +1 вправо
    hold: 0, // сколько секунд руль удерживается в повёрнутом положении
    angle: 0, // текущий угол руля
  };

  return { group: g, heads, lightMat, headlightGlow, max, kaban, sveta, driver };
}

// Бутылка вина: тёмно-зелёное стекло, золотистая фольга, светлая этикетка
// (водочная бутылка из npc.js — другой реквизит, не дублируем)
function makeWineBottle() {
  const g = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2e4a26,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.95,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.26, 14), glassMat);
  body.position.y = -0.03;
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.06, 0.06, 14), glassMat);
  shoulder.position.y = 0.13;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 10), glassMat);
  neck.position.y = 0.185;
  const foil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.045, 10),
    new THREE.MeshStandardMaterial({ color: 0xb08d2f, roughness: 0.4, metalness: 0.5 })
  );
  foil.position.y = 0.215;
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.062, 0.09, 14),
    new THREE.MeshStandardMaterial({ color: 0xe9e0c8, roughness: 0.7 })
  );
  label.position.y = -0.03;
  g.add(body, shoulder, neck, foil, label);
  g.scale.setScalar(2.0); // крупные бутылки — хорошо читаются в меню
  g.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  return g;
}