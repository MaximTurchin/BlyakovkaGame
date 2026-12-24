import { INTERACTION } from './config.js';
import { knockNPC, patNPC } from './npc.js';
import { patCat } from './creatures.js';
import { sound } from './sound.js';

// Bonk: ищет ближайшую цель и запускает сценарий:
// Максу (pat: true) и коту — headpat: появляется временная гладящая рука
// над головой цели (patHand), остальным NPC — удар битой с падением на пол
// и звёздочками. Слизни в поиск цели не попадают — они не реагируют.
// Если рядом никого нет — Светланикус всё равно делает замах битой.
export class Interaction {
  // onHit — колбэк успешного Bonk/headpat по NPC (+1 к счётчику, см. js/ui.js)
  constructor(input, player, npcs, creatures, patHand, onHit = null) {
    this.input = input;
    this.player = player;
    this.npcs = npcs;
    this.creatures = creatures;
    this.patHand = patHand;
    this.onHit = onHit ?? (() => {});
    this.cooldown = 0;
  }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);

    // Во время кулдауна просто гасим накопленные клики.
    // Идущая анимация bonk новые клики не блокирует — замах можно начать заново
    if (this.cooldown > 0) {
      this.input.consumeBonk();
      return;
    }
    if (!this.input.consumeBonk()) return;

    this.cooldown = INTERACTION.cooldown;
    const target = this._findTarget();

    if (target?.pat) {
      // headpat: игрок доворачивается к цели, а хлопающая рука — отдельная
      // временная сущность над головой цели
      this.player.faceTowards(target.group.position);
      this.patHand.spawn(target.group, target.patHeadY, target.headZOff ?? 0);
      if (target.kind === 'cat') {
        patCat(target); // хвост вверх (кот счёт не ведёт)
        sound.meow(); // кот мурлычет-мяукает
      } else {
        patNPC(target); // «стояние» на месте + «смущённое» лицо
        sound.nya(); // «ня» при headpat по NPC
        this.onHit(); // headpat по NPC засчитывается в счётчик
      }
    } else {
      // target может быть null — бита всё равно махнет («бонок в пустоту»)
      sound.squeak(); // взмах биты
      // крик боли — только при успешном попадании по NPC (в момент удара)
      this.player.playBonk(target ?? null, target ? () => sound.cry() : null);
      if (target) this.onHit(); // удар битой пришёлся по NPC
    }
  }

  _findTarget() {
    const pp = this.player.group.position;
    let best = null;
    let bestDist = INTERACTION.radius;
    for (const npc of this.npcs) {
      // оглушён / встаёт / «стоит» после headpat — не цель
      if (npc.state !== 'idle') continue;
      // после оглушения NPC неуязвим к Bonk/headpat, пока убегает
      if (npc.fleeT > 0) continue;
      const d = Math.hypot(npc.group.position.x - pp.x, npc.group.position.z - pp.z);
      if (d < bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    // Кот — цель для headpat: у него нет состояний (всегда «живой»),
    // поэтому проверяем его отдельно от NPC
    const cat = this.creatures.cat;
    const dc = Math.hypot(cat.group.position.x - pp.x, cat.group.position.z - pp.z);
    if (dc < bestDist) {
      bestDist = dc;
      best = cat;
    }
    return best;
  }
}
