import * as THREE from 'three';
import { Input } from './input.js';
import { FollowCamera } from './camera.js';
import { Player } from './player.js';
import { buildWorld } from './world.js';
import { spawnNPCs, updateNPCs } from './npc.js';
import { spawnCreatures, updateCreatures } from './creatures.js';
import { PatHand } from './patHand.js';
import { Interaction } from './interaction.js';
import { UI } from './ui.js';
import { MainMenu } from './menu.js';
import { sound } from './sound.js';
import { leadersOnline, loadOnlineLeaders, saveOnlineLeader } from './leaders.js';

// --- Сцена и рендерер ---
const scene = new THREE.Scene();
const world = buildWorld(scene);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
document.getElementById('scene').appendChild(renderer.domElement);

// --- Игровые сущности ---
const input = new Input(renderer.domElement);
const followCam = new FollowCamera(camera, input);
const player = new Player(scene, input, world.colliders);
const npcs = spawnNPCs(scene, world.colliders);
// живность спавним с учётом занятых NPC-точками, чтобы не появляться поверх них
const creatures = spawnCreatures(
  scene,
  world.colliders,
  npcs.map((n) => [n.group.position.x, n.group.position.z])
); // слизни и кот
const patHand = new PatHand(scene); // временная рука для headpat

// --- Главное меню ---
// Пока не нажат «Старт», показывается меню: слева анимация такси (menu.js),
// справа кнопки и сверху название (index.html). Игровой мир уже построен —
// «Старт» лишь прячет меню, обнуляет раунд и ставит игрока на спавн.
// Режим: 'menu' — главное меню, 'game' — идущий раунд. Колбэки меню и UI
// ссылаются друг на друга, но вызываются только по кликам (уже после
// инициализации обоих).
let mode = 'menu';
// Звук: в меню — гул мотора такси, в игре — фанфары. До первого жеста
// пользователя звук недоступен — sound.js запомнит намерение и включит
// само (см. js/sound.js).
sound.setEngine(true);
const ui = new UI({
  onMainMenu: () => {
    ui.closeMenu(); // окошко паузы закрывается
    mode = 'menu';
    menu.show();
    sound.setMusic(false); // музыка игры — стоп
    sound.setRunning(false);
    sound.setEngine(true); // мотор такси — снова в меню
  },
});
const menu = new MainMenu({
  onStart: () => {
    mode = 'game';
    menu.hide();
    ui.startNewRound(); // счётчик и секундомер с нуля
    player.resetToSpawn();
    sound.setEngine(false); // мотор — стоп
    sound.setMusic(true); // фанфары «в стиле Фор Бойяр»
  },
});

const interaction = new Interaction(
  input,
  player,
  npcs,
  creatures,
  patHand,
  () => ui.registerHit() // успешный Bonk/headpat по NPC — +1 к счётчику
);

// --- Адаптивность ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  menu.resize();
});

// Отладочный хендл: доступ из консоли браузера (и автотестов)
window.__game = {
  scene, camera, renderer, player, npcs, creatures, patHand,
  followCam, input, interaction, ui, colliders: world.colliders, menu,
  sound,
  leaders: { leadersOnline, loadOnlineLeaders, saveOnlineLeader },
  get mode() {
    return mode;
  },
};

// --- Игровой цикл ---
const clock = new THREE.Clock();
let gameTime = 0; // время анимаций: не накапливается на паузе
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05); // защита от «скачков» после лагов

  if (mode === 'menu') {
    // Главное меню: анимируется только такси; мир заморожен. Накопленные
    // клики и движения мыши сбрасываем, чтобы они не «сработали» после «Старт»
    menu.update(dt);
    input.consumeBonk();
    input.endFrame();
    renderer.render(menu.scene, menu.camera);
    return;
  }

  if (ui.paused) {
    // пауза: мир заморожен. Накопленные клики и движения мыши сбрасываем,
    // чтобы они не «сработали» после выхода из паузы
    input.consumeBonk();
    sound.setRunning(false); // бег на паузе не звучит
    input.endFrame();
    renderer.render(scene, camera);
    return;
  }
  gameTime += dt;

  interaction.update(dt);
  player.update(dt, followCam.yaw);
  sound.setRunning(player.sprinting); // шуршащий звук быстрого бега
  updateNPCs(npcs, gameTime, dt, player.group.position, world.colliders);
  updateCreatures(creatures, gameTime, dt, world.colliders);
  patHand.update(dt);
  followCam.update(player.group.position, dt);
  input.endFrame();
  ui.update(dt); // секундомер

  renderer.render(scene, camera);
});