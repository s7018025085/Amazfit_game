import * as hmUI from '@zos/ui'
import { exit } from '@zos/router'
import { LocalStorage } from '@zos/storage'
import GameEngine from '../../src/GameEngine'
import Renderer from '../../src/Renderer'
import CrownController from '../../src/CrownController'
import SaveManager from '../../src/SaveManager'
import Config from '../../src/Config'

// Диагностика коронки тормозит (обновляет виджеты на каждое событие) — по умолчанию выключена
const SHOW_CROWN_DEBUG = false

// true = платформа на отдельном слое и перерисовывается сразу по событию коронки/тапа.
// Если вдруг не хватает памяти (два canvas) — поставьте false, всё будет на одном слое.
const SPLIT_SHIP = true

let canvas
let renderer
let engine
let crown
let saveManager
let timer
let running = false
let gameOverSaved = false
let levelSaved = 0
let previous = 0
let debugText = null
let overlayImg = null
let menuContinueButton = null
let menuNewButton = null
let currentOverlay = ''
let slotImgs = []
let slotSig = ''
let finishedAt = 0
let debugText2 = null
let shipCanvas = null
let lastShipDraw = 0
let hud = null
let hudShown = false
let hudScore = -1
let hudLives = -1
let hudLevel = -1
let slotBadges = []
let slotTexts = []
let slotSecs = []
let frameAvg = 0
let frameCount = 0
// удержание стрелки: -1/0/+1 (+1 = влево, угол растёт)
let holdDir = 0
let holdSince = 0

// Мгновенная перерисовка платформы (не чаще раза в ~16 мс)
function fastShip() {
  if (!renderer) return
  const t = Date.now()
  if (t - lastShipDraw < 16) return
  lastShipDraw = t
  renderer.renderShip(engine)
}

function showError(where, err) {
  const msg = where + ': ' + (err && err.message ? err.message : String(err))
  console.log('[OrbitalBlaster] ' + msg)
  try {
    hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: 480, h: 480, color: 0x200000 })
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 40, y: 90, w: 400, h: 300, color: 0xffffff, text_size: 24,
      text: msg, text_style: hmUI.text_style.WRAP
    })
  } catch (_) {}
}

Page({
  onInit() {
    try { this.init() } catch (e) { this.failed = true; showError('onInit', e) }
  },

  init() {
    const storage = typeof LocalStorage === 'function' ? new LocalStorage() : null
    saveManager = new SaveManager(storage)
    const saveData = saveManager.load()

    engine = new GameEngine(saveData)
    crown = new CrownController()
    crown.setSensitivity(saveData.crownSensitivity)
  },

  build() {
    if (this.failed) return
    try { this.buildGame() } catch (e) { showError('build', e) }
  },

  buildGame() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: 480, h: 480, color: 0x050816 })
    // Слои (снизу вверх): статичный фон с HUD-рамками -> иконки бонусов -> полноэкранный
    // оверлей (меню/пауза/конец игры) -> canvas с динамикой. Фон — готовая картинка,
    // поэтому на каждом кадре его перерисовывать не нужно.
    hmUI.createWidget(hmUI.widget.IMG, { x: 0, y: 0, w: 480, h: 480, src: 'bg_game.png' })

    const sl = Config.ui.slots
    slotImgs = []
    for (let i = 0; i < sl.max; i++) {
      const img = hmUI.createWidget(hmUI.widget.IMG, {
        x: sl.x - sl.size / 2, y: sl.y0 + i * sl.step - 10, w: sl.size, h: sl.size, src: 'ic_double.png'
      })
      img.setProperty(hmUI.prop.VISIBLE, false)
      slotImgs.push(img)
    }
    slotSig = ''

    // Таймеры бонусов — обычные виджеты, обновляются раз в секунду (раньше рисовались
    // через canvas.drawText каждый кадр — самая дорогая операция)
    slotBadges = []
    slotTexts = []
    slotSecs = []
    for (let i = 0; i < sl.max; i++) {
      const y = sl.y0 + i * sl.step
      const badge = hmUI.createWidget(hmUI.widget.CIRCLE, { center_x: sl.x + 13, center_y: y + 12, radius: 10, color: 0x050a1c })
      const txt = hmUI.createWidget(hmUI.widget.TEXT, {
        x: sl.x - 7, y: y + 1, w: 40, h: 22, color: 0xffe66d, text_size: 16,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V, text: ''
      })
      badge.setProperty(hmUI.prop.VISIBLE, false)
      txt.setProperty(hmUI.prop.VISIBLE, false)
      slotBadges.push(badge)
      slotTexts.push(txt)
      slotSecs.push(-1)
    }

    // HUD: счёт, жизни, уровень — тоже виджеты, меняются только при изменении значения
    const mkText = (x, y, w, size, color, align) => hmUI.createWidget(hmUI.widget.TEXT, {
      x, y, w, h: size + 10, color, text_size: size, align_h: align, text: ''
    })
    hud = {
      score: mkText(140, 45, 200, 30, 0xffffff, hmUI.align.CENTER_H),
      lives: mkText(150, 65, 50, 28, 0xffffff, hmUI.align.LEFT),
      level: mkText(259, 76, 60, 24, 0xffe14a, hmUI.align.RIGHT),
      total: mkText(319, 76, 60, 24, 0xffffff, hmUI.align.LEFT)
    }
    hud.total.setProperty(hmUI.prop.TEXT, '/10')
    Object.keys(hud).forEach((k) => hud[k].setProperty(hmUI.prop.VISIBLE, false))
    hudShown = false

    overlayImg = hmUI.createWidget(hmUI.widget.IMG, { x: 0, y: 0, w: 480, h: 480, src: 'ui_menu.png' })
    currentOverlay = 'ui_menu.png'

    canvas = hmUI.createWidget(hmUI.widget.CANVAS, {
      x: 0,
      y: 0,
      w: 480,
      h: 480
    })

    // Слой платформы поверх мира (создаётся последним => сверху и принимает тапы)
    shipCanvas = SPLIT_SHIP
      ? hmUI.createWidget(hmUI.widget.CANVAS, { x: 0, y: 0, w: 480, h: 480 })
      : null

    // Настоящие кнопки hmUI.BUTTON. Раньше здесь был непрозрачный FILL_RECT,
    // который закрывал START на фоновой картинке, а TEXT не имел собственного
    // обработчика нажатия и находился выше canvas-слоя, принимавшего тапы.
    // Кнопки сами получают нажатия через click_func и не зависят от canvas.
    menuContinueButton = hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 105, y: 278, w: 270, h: 52,
      text: 'CONTINUE', text_size: 23, color: 0x8dffe5,
      normal_color: 0x07142e, press_color: 0x17345a, radius: 25,
      click_func: () => { if (engine.state.state === 'MENU') this.continueGame() }
    })
    menuNewButton = hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 105, y: 331, w: 270, h: 45,
      text: 'NEW GAME', text_size: 21, color: 0xffffff,
      normal_color: 0x101a38, press_color: 0x263d68, radius: 23,
      click_func: () => { if (engine.state.state === 'MENU') this.beginNewGame() }
    })

    renderer = new Renderer(canvas, shipCanvas)
    renderer.widgetHud = true

    // Маленькая диагностическая строка сверху: показывает, приходят ли события коронки.
    // Чтобы убрать — поставьте SHOW_CROWN_DEBUG = false в начале файла.
    if (SHOW_CROWN_DEBUG) {
      const mk = (y) => hmUI.createWidget(hmUI.widget.TEXT, {
        x: 70, y, w: 340, h: 30, color: 0x88ccff, text_size: 20,
        align_h: hmUI.align.CENTER_H, text: ''
      })
      debugText = mk(60)
      debugText2 = mk(90)
      crown.onDebug = () => {
        if (!debugText) return
        if (crown.error) {
          debugText.setProperty(hmUI.prop.TEXT, 'ERR: ' + crown.error)
          return
        }
        debugText.setProperty(hmUI.prop.TEXT, 'ev:' + crown.events + ' d:' + crown.lastRaw + ' a:' + Math.round(crown.angle))
        debugText2.setProperty(hmUI.prop.TEXT, crown.history.join(' ') + ' | k:' + crown.keyEvents + ' ' + crown.lastKey)
      }
    }

    crown.start((angle) => {
      // На паузе платформа не двигается
      if (engine.state.state === 'PAUSED') return
      engine.setPlayerAngle(angle)
      fastShip()
    })

    // Слушатели вешаем на верхний слой, иначе он перехватит касания
    const touchLayer = shipCanvas || canvas
    if (typeof touchLayer.addEventListener === 'function') {
      touchLayer.addEventListener(hmUI.event.CLICK_DOWN, (event) => {
        this.handleTouch(event)
      })
      const release = () => { holdDir = 0 }
      if (hmUI.event.CLICK_UP !== undefined) touchLayer.addEventListener(hmUI.event.CLICK_UP, release)
      if (hmUI.event.MOVE_OUT !== undefined) touchLayer.addEventListener(hmUI.event.MOVE_OUT, release)
    }

    engine.state.change('MENU')
    renderer.render(engine)

    previous = Date.now()
    running = true
    this.loop()
  },

  // Цикл через setTimeout, а не setInterval: после каждого кадра гарантированно
  // остаётся пауза, и события коронки успевают обработаться, а не стоят в очереди
  loop() {
    if (!running) return
    const t0 = Date.now()
    try { this.tick() } catch (e) { running = false; showError('tick', e); return }
    const spent = Date.now() - t0
    // Если кадр в среднем дороже ~42 мс, отключаем «красивую» отрисовку (меньше вызовов canvas)
    frameAvg = frameAvg * 0.9 + spent * 0.1
    if (Config.ui.fancy && ++frameCount > 40 && frameAvg > 42) Config.ui.fancy = false
    timer = setTimeout(() => this.loop(), Math.max(12, 33 - spent))
  },

  tick() {
    {
      const now = Date.now()
      const dt = Math.min(0.05, (now - previous) / 1000)
      previous = now

      const st = engine.state.state

      // удержание стрелки: после короткой паузы платформа плавно едет
      if (holdDir !== 0) {
        if (st !== 'PLAYING' || now - holdSince > Config.ui.arrows.maxHold) {
          holdDir = 0
        } else if (now - holdSince > Config.ui.arrows.holdDelay) {
          this.moveBy(holdDir * Config.ui.arrows.holdSpeed * dt)
        }
      }

      if (st === 'PLAYING' || st === 'LEVEL_COMPLETE') engine.update(dt)

      const finished = engine.state.state === 'GAME_OVER' || engine.state.state === 'VICTORY'
      if (finished && !gameOverSaved) {
        engine.saveData.highScore = Math.max(engine.saveData.highScore, engine.score)
        engine.saveData.totalScore += engine.score
        engine.saveData.maxLevel = Math.max(engine.saveData.maxLevel, engine.level)
        engine.saveData.blocksDestroyed += engine.destroyed
        engine.saveData.resumeLevel = engine.level
        engine.saveData.runScore = 0
        engine.saveData.runDestroyed = 0
        saveManager.save(engine.saveData)
        gameOverSaved = true
        finishedAt = Date.now()
      }

      if (engine.level > levelSaved) {
        engine.saveData.maxLevel = Math.max(engine.saveData.maxLevel, engine.level)
        engine.saveData.unlockedLevel = Math.max(engine.saveData.unlockedLevel || 1, engine.level)
        engine.saveData.resumeLevel = engine.level
        engine.saveData.runScore = engine.score
        engine.saveData.runDestroyed = engine.destroyed
        saveManager.save(engine.saveData)
        levelSaved = engine.level
      }

      renderer.render(engine)
      renderer.renderShip(engine)
      this.syncUi()
      this.syncHud()
    }
  },

  moveBy(deltaAngle) {
    crown.setAngle(engine.player.angle + deltaAngle)
    engine.setPlayerAngle(crown.angle)
    fastShip()
  },

  // Счёт/жизни/уровень: setProperty только когда значение изменилось
  syncHud() {
    if (!hud) return
    const st = engine.state.state
    const show = st === 'PLAYING' || st === 'LEVEL_COMPLETE'
    if (show !== hudShown) {
      hudShown = show
      Object.keys(hud).forEach((k) => hud[k].setProperty(hmUI.prop.VISIBLE, show))
      hudScore = -1
      hudLives = -1
      hudLevel = -1
    }
    if (!show) return
    if (engine.score !== hudScore) { hudScore = engine.score; hud.score.setProperty(hmUI.prop.TEXT, String(hudScore)) }
    if (engine.lives !== hudLives) { hudLives = engine.lives; hud.lives.setProperty(hmUI.prop.TEXT, String(hudLives)) }
    if (engine.level !== hudLevel) { hudLevel = engine.level; hud.level.setProperty(hmUI.prop.TEXT, String(hudLevel)) }
  },

  // Оверлей по состоянию игры + иконки активных бонусов (обновляем только при изменении)
  syncUi() {
    const isMenu = engine.state.state === 'MENU'
    if (menuContinueButton) {
      menuContinueButton.setProperty(hmUI.prop.VISIBLE, isMenu)
      menuNewButton.setProperty(hmUI.prop.VISIBLE, isMenu)
      menuContinueButton.setProperty(hmUI.prop.TEXT, 'CONTINUE  ' + Math.max(1, engine.saveData.resumeLevel || 1))
    }
    const wanted = Renderer.overlayFor(engine.state.state)
    if (wanted !== currentOverlay) {
      currentOverlay = wanted
      if (wanted) {
        overlayImg.setProperty(hmUI.prop.SRC, wanted)
        overlayImg.setProperty(hmUI.prop.VISIBLE, true)
      } else {
        overlayImg.setProperty(hmUI.prop.VISIBLE, false)
      }
    }

    const keys = Object.keys(engine.activeBonuses).slice(0, Config.ui.slots.max)
    const sig = keys.join(',')
    if (sig !== slotSig) {
      slotSig = sig
      slotImgs.forEach((img, i) => {
        const info = keys[i] && Config.ui.bonusIcons[keys[i]]
        if (info) {
          img.setProperty(hmUI.prop.SRC, info.src)
          img.setProperty(hmUI.prop.VISIBLE, true)
        } else {
          img.setProperty(hmUI.prop.VISIBLE, false)
        }
      })
    }

    // таймеры бонусов (обновляются раз в секунду)
    for (let i = 0; i < slotBadges.length; i++) {
      const type = keys[i]
      const sec = type ? Math.max(0, Math.ceil((engine.activeBonuses[type] - engine.clock) / 1000)) : -1
      if (sec === slotSecs[i]) continue
      slotSecs[i] = sec
      const on = sec >= 0
      slotBadges[i].setProperty(hmUI.prop.VISIBLE, on)
      slotTexts[i].setProperty(hmUI.prop.VISIBLE, on)
      if (on) slotTexts[i].setProperty(hmUI.prop.TEXT, String(sec))
    }
  },

  handleTouch(event) {
    if (!event) return
    const x = typeof event.x === 'number' ? event.x : (typeof event.clientX === 'number' ? event.clientX : 240)
    const y = typeof event.y === 'number' ? event.y : (typeof event.clientY === 'number' ? event.clientY : -1)

    const st = engine.state.state
    if (st === 'MENU') {
      if (y >= 330 && y <= 390) {
        this.beginNewGame()
      } else if (y >= 275 && y < 330) {
        this.continueGame()
      }
    } else if (st === 'GAME_OVER' || st === 'VICTORY') {
      // после окончания короткая задержка, чтобы случайный тап не перезапустил игру сразу
      if (Date.now() - finishedAt < 700) return
      if (st === 'GAME_OVER') this.continueGame()
      else this.beginNewGame()
    } else if (st === 'PLAYING' && this.arrowZone(x, y) !== 0) {
      // тап по стрелке: сразу шаг + при удержании плавное движение
      holdDir = this.arrowZone(x, y)
      holdSince = Date.now()
      this.moveBy(holdDir * Config.ui.arrows.tapStep)
    } else if (st === 'PLAYING' && ((x > 400 && y < 260) || this.inPauseButton(x, y))) {
      holdDir = 0
      engine.state.change('PAUSED')
    } else if (st === 'PLAYING') {
      // x=0 — левый край => угол 135° (платформа слева); раньше было зеркально
      crown.setAngle(135 - (135 - 45) * (x / 480))
      engine.setPlayerAngle(crown.angle)
      fastShip()
    } else if (st === 'PAUSED') {
      this.handlePauseMenuTouch(x, y)
    }
  },

  // +1 = левая стрелка (едем влево), -1 = правая, 0 = мимо
  arrowZone(x, y) {
    const a = Config.ui.arrows
    const r2 = a.hit * a.hit
    if ((x - a.left.cx) * (x - a.left.cx) + (y - a.left.cy) * (y - a.left.cy) < r2) return 1
    if ((x - a.right.cx) * (x - a.right.cx) + (y - a.right.cy) * (y - a.right.cy) < r2) return -1
    return 0
  },

  inPauseButton(x, y) {
    const pb = Config.ui.pause
    return (x - pb.cx) * (x - pb.cx) + (y - pb.cy) * (y - pb.cy) < pb.hit * pb.hit
  },

  handlePauseMenuTouch(x, y) {
    const menu = Config.pauseMenu
    if (x < menu.x || x > menu.x + menu.w) return
    const item = menu.items.find((it) => y >= it.y && y <= it.y + menu.h)
    if (!item) return

    if (item.id === 'resume') {
      crown.setAngle(engine.player.angle)
      previous = Date.now()
      engine.state.change('PLAYING')
    } else if (item.id === 'menu') {
      this.saveProgress()
      engine.blocks = []
      engine.projectiles = []
      engine.enemyShots = []
      engine.bonuses = []
      engine.particles = []
      engine.activeBonuses = {}
      engine.state.change('MENU')
    } else if (item.id === 'exit') {
      this.saveProgress()
      try { exit() } catch (e) { showError('exit', e) }
    }
  },

  // Сохраняем прогресс, когда игрок выходит из партии вручную
  saveProgress() {
    if (!gameOverSaved) {
      engine.saveData.highScore = Math.max(engine.saveData.highScore, engine.score)
      engine.saveData.maxLevel = Math.max(engine.saveData.maxLevel, engine.level)
      engine.saveData.resumeLevel = engine.level
      engine.saveData.unlockedLevel = Math.max(engine.saveData.unlockedLevel || 1, engine.level)
      engine.saveData.runScore = engine.score
      engine.saveData.runDestroyed = engine.destroyed
      gameOverSaved = true
    }
    saveManager.save(engine.saveData)
  },

  continueGame() {
    const level = Math.max(1, engine.saveData.resumeLevel || engine.saveData.unlockedLevel || 1)
    const score = Math.max(0, engine.saveData.runScore || 0)
    const destroyed = Math.max(0, engine.saveData.runDestroyed || 0)
    engine.start(level, score, destroyed)
    crown.setAngle(90)
    this.persistAfterGameStart(false)
  },

  beginNewGame() {
    engine.start(1, 0, 0)
    crown.setAngle(90)
    engine.saveData.resumeLevel = 1
    engine.saveData.runScore = 0
    engine.saveData.runDestroyed = 0
    this.persistAfterGameStart(true)
  },

  persistAfterGameStart(isNewGame) {
    engine.saveData.gamesPlayed++
    if (isNewGame) engine.saveData.resumeLevel = 1
    gameOverSaved = false
    levelSaved = engine.level
    saveManager.save(engine.saveData)
  },

  onDestroy() {
    running = false
    holdDir = 0
    if (timer) clearTimeout(timer)
    if (saveManager && engine) {
      if (engine.state.state === 'PLAYING' || engine.state.state === 'LEVEL_COMPLETE' || engine.state.state === 'PAUSED') {
        engine.saveData.resumeLevel = engine.level
        engine.saveData.unlockedLevel = Math.max(engine.saveData.unlockedLevel || 1, engine.level)
        engine.saveData.maxLevel = Math.max(engine.saveData.maxLevel || 1, engine.level)
        engine.saveData.runScore = engine.score
        engine.saveData.runDestroyed = engine.destroyed
      }
      saveManager.save(engine.saveData)
    }
  }
})
