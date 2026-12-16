export default {
  screen: { width: 480, height: 480, cx: 240, cy: 240, radius: 228 },
  player: {
    orbitRadius: 205,
    angleMin: 45,
    angleMax: 135,
    platformAngleWidth: 38,
    sensitivity: 0.25,
    lives: 3
  },
  cannon: { fireInterval: 420, projectileSpeed: 380, projectileRadius: 5 },
  block: { radius: 24, hp: 1, rows: 3, cols: 7, spacing: 58, bonusChance: 0.12 },
  physics: { cap: 60 },
  // Оформление интерфейса (картинки лежат в assets/default.r/, см. tools/gen_assets.py)
  ui: {
    fancy: true, // false = упрощённая отрисовка блоков/снарядов (если вдруг не хватает FPS)
    pause: { cx: 388, cy: 96, hit: 40 }, // круглая кнопка паузы в HUD
    // Тап-зоны на жёлтых стрелках (центры совпадают со стрелками в bg_game.png).
    // left: стрелка слева = платформа едет влево (угол растёт), right — наоборот.
    arrows: {
      left: { cx: 59, cy: 336 }, right: { cx: 421, cy: 336 },
      hit: 70,        // радиус зоны нажатия, px
      tapStep: 7,     // на сколько градусов сдвигается платформа за короткий тап
      holdDelay: 160, // мс до начала плавного движения при удержании
      holdSpeed: 110, // градусов в секунду при удержании
      maxHold: 1500   // страховка: если CLICK_UP не пришёл, останавливаемся
    },
    slots: { x: 424, y0: 150, step: 42, size: 44, max: 5 }, // колонка активных бонусов справа
    // Позиции динамических значений внутри панелей, нарисованных в ui_*.png
    values: { menuBest: 222, overScore: 190, overBest: 256 },
    bonusIcons: {
      DOUBLE_SHOT: { src: 'ic_double.png', color: 0x4aa8ff },
      POWER_CANNON: { src: 'ic_power.png', color: 0xffa528 },
      WIDE_PLATFORM: { src: 'ic_wide.png', color: 0xaa6eff },
      SHIELD: { src: 'ic_shield.png', color: 0x46e678 },
      MAGNET: { src: 'ic_magnet.png', color: 0xffbe32 }
    }
  },
  pauseMenu: {
    x: 90, w: 300, h: 56,
    items: [
      { id: 'resume', label: 'RESUME', y: 185, color: 0x1f6f5c },
      { id: 'menu', label: 'MAIN MENU', y: 253, color: 0x1d3550 },
      { id: 'exit', label: 'EXIT GAME', y: 321, color: 0x6b2335 }
    ]
  },
  bonuses: {
    DOUBLE_SHOT: { duration: 10000, weight: 22 },
    POWER_CANNON: { duration: 12000, weight: 20 },
    WIDE_PLATFORM: { duration: 14000, weight: 20 },
    SHIELD: { duration: 10000, weight: 18 },
    MAGNET: { duration: 12000, weight: 20 }
  },
  score: { block: 100, level: 1000, bonus: 250 },
  save: { version: 2, key: 'orbital_blaster_save_v2' }
}
