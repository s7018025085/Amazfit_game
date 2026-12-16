import Config from './Config'

// Цвета блоков (в стиле концепта: ярко-неоновые «кристаллы»)
const BLOCK_COLORS = {
  normal: 0x2f8bff,
  armored: 0xff8a1f,
  moving: 0xa05cff,
  explosive: 0xff3d5e,
  bonus: 0x3cf05a,
  boss: 0xff2fd6
}

// Состояния, в которых экран статичен и его не нужно перерисовывать каждый кадр
const STATIC_STATES = { MENU: 1, PAUSED: 1, GAME_OVER: 1, VICTORY: 1 }

function shade(color, f) {
  const r = Math.min(255, Math.round(((color >> 16) & 255) * f))
  const g = Math.min(255, Math.round(((color >> 8) & 255) * f))
  const b = Math.min(255, Math.round((color & 255) * f))
  return (r << 16) | (g << 8) | b
}

function tint(color, k) {
  const r = Math.round(((color >> 16) & 255) * (1 - k) + 255 * k)
  const g = Math.round(((color >> 8) & 255) * (1 - k) + 255 * k)
  const b = Math.round((color & 255) * (1 - k) + 255 * k)
  return (r << 16) | (g << 8) | b
}

export default class Renderer {
  // canvas — слой мира (блоки, снаряды, частицы); shipCanvas — отдельный слой платформы.
  // Платформа перерисовывается сразу по событию коронки, не дожидаясь тяжёлого кадра мира.
  // Если shipCanvas не передан — платформа рисуется на общем canvas, как раньше.
  constructor(canvas, shipCanvas) {
    this.canvas = canvas
    this.shipCanvas = shipCanvas || null
    this.widgetHud = false // true = HUD рисуют TEXT-виджеты (см. pages/index/index.js)
    this.lastStatic = ''
    this.lastShipKey = ''
    this.pc = -1
    this.pw = -1
    this.pCanvas = null
  }

  // setPaint вызываем только при смене цвета/толщины — лишние вызовы моста стоят времени
  paint(color, width) {
    if (typeof this.canvas.setPaint !== 'function') return
    if (color === this.pc && width === this.pw && this.canvas === this.pCanvas) return
    this.pc = color
    this.pw = width
    this.pCanvas = this.canvas
    this.canvas.setPaint({ color, line_width: width })
  }

  renderShip(engine) {
    if (!this.shipCanvas) return
    const st = engine.state.state
    const show = st === 'PLAYING' || st === 'LEVEL_COMPLETE'
    const p = engine.player
    const blink = engine.invuln > 0 && Math.floor(engine.invuln / 100) % 2 === 0
    const key = show ? Math.round(p.angle * 4) + '|' + p.width + '|' + p.shield + '|' + (p.edgeCannons ? 1 : 0) + '|' + (blink ? 1 : 0) : 'off'
    if (key === this.lastShipKey) return
    this.lastShipKey = key
    const main = this.canvas
    this.canvas = this.shipCanvas
    if (typeof this.canvas.clear === 'function') this.canvas.clear({ x: 10, y: 300, w: 460, h: 180 })
    if (show) this.drawPlatform(engine)
    this.canvas = main
  }

  clear() {
    if (!this.canvas) return
    if (typeof this.canvas.clear === 'function') {
      this.canvas.clear({ x: 0, y: 0, w: 480, h: 480 })
    }
  }

  fillCircle(x, y, radius, color) {
    if (!this.canvas || radius < 0.5) return
    if (typeof this.canvas.drawCircle === 'function') {
      this.canvas.drawCircle({ center_x: Math.round(x), center_y: Math.round(y), radius: Math.round(radius), color })
    }
  }

  fillRect(x, y, w, h, color, radius) {
    if (!this.canvas) return
    if (typeof this.canvas.drawRect === 'function') {
      this.canvas.drawRect({
        x1: Math.round(x), y1: Math.round(y), x2: Math.round(x + w), y2: Math.round(y + h), color, radius: radius || 0
      })
    }
  }

  // Линия заданной толщины. Если canvas не умеет линии — рисуем кружками.
  line(x1, y1, x2, y2, width, color) {
    if (!this.canvas) return
    if (typeof this.canvas.drawLine === 'function') {
      this.paint(color, width)
      this.canvas.drawLine({
        x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), color, line_width: width
      })
    } else {
      const len = Math.max(1, Math.round(Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1)) / (width * 0.6)))
      for (let i = 0; i <= len; i++) {
        this.fillCircle(x1 + (x2 - x1) * i / len, y1 + (y2 - y1) * i / len, width / 2, color)
      }
    }
  }

  ring(cx, cy, radius, width, color) {
    if (!this.canvas) return
    if (typeof this.canvas.strokeCircle === 'function') {
      this.paint(color, width)
      this.canvas.strokeCircle({
        center_x: Math.round(cx), center_y: Math.round(cy), radius: Math.round(radius), color, line_width: width
      })
    } else {
      this.fillCircle(cx, cy, radius, color)
      this.fillCircle(cx, cy, radius - width, 0x000000)
    }
  }

  text(text, x, y, size, color) {
    if (!this.canvas) return
    if (typeof this.canvas.drawText === 'function') {
      this.canvas.drawText({
        text: String(text), x: Math.round(x), y: Math.round(y), w: Math.max(40, 480 - Math.round(x)), h: size + 10,
        text_size: size, color
      })
    }
  }

  // Ширина символа ~0.56 от размера шрифта
  textWidth(text, size) {
    return String(text).length * size * 0.56
  }

  centeredText(text, y, size, color, cx) {
    const c = typeof cx === 'number' ? cx : Config.screen.cx
    this.text(text, Math.round(c - this.textWidth(text, size) / 2), y, size, color)
  }

  // ---------------------------------------------------------------- блоки

  drawBlock(block) {
    const base = BLOCK_COLORS[block.type] || BLOCK_COLORS.normal
    const flash = block.hitFlash > 0
    const color = flash ? 0xffffff : base
    const r = block.radius
    if (Config.ui.fancy) {
      this.fillCircle(block.x, block.y, r, shade(color, 0.5)) // тёмный контур-грань
      this.fillCircle(block.x, block.y, r - 3, color)
      this.fillCircle(block.x - r * 0.28, block.y - r * 0.3, r * 0.3, tint(color, 0.6)) // блик
      if (block.type === 'explosive') this.ring(block.x, block.y, r * 0.55, 2, 0xffd0d8)
      if (block.type === 'boss') this.ring(block.x, block.y, r * 0.7, 3, 0xffc4f4)
    } else {
      this.fillCircle(block.x, block.y, r, color)
    }
    if (block.maxHp > 1) this.centeredText(block.hp, Math.round(block.y - 11), 22, 0x08102a, block.x)
    block.hitFlash = Math.max(0, block.hitFlash - 16)
  }

  // ---------------------------------------------------------------- бонусы (падающие)

  drawPickup(bonus) {
    const info = Config.ui.bonusIcons[bonus.type]
    const color = info ? info.color : 0xffffff
    const x = bonus.x
    const y = bonus.y
    if (Config.ui.fancy) this.line(x, y - 28, x, y - 10, 3, shade(color, 0.55))
    this.fillCircle(x, y, 15, 0x08102a)
    this.ring(x, y, 14, 3, color)
    switch (bonus.type) {
      case 'DOUBLE_SHOT':
        this.fillRect(x - 6, y - 6, 4, 12, 0xa8d4ff)
        this.fillRect(x + 2, y - 6, 4, 12, 0xa8d4ff)
        break
      case 'POWER_CANNON':
        this.fillCircle(x - 3, y + 3, 5, 0x6a8cc8)
        this.line(x - 3, y + 3, x + 6, y - 6, 5, 0xffb43c)
        break
      case 'WIDE_PLATFORM':
        this.line(x - 8, y + 4, x + 8, y + 4, 4, 0xb49aff)
        this.line(x - 5, y - 1, x, y - 6, 2, 0xe0d0ff)
        this.line(x, y - 6, x + 5, y - 1, 2, 0xe0d0ff)
        break
      case 'SHIELD':
        this.fillCircle(x, y, 7, 0x2f7fe6)
        this.fillCircle(x, y - 1, 3, 0xaed6ff)
        break
      case 'MAGNET':
        this.ring(x, y + 2, 6, 4, 0xeb323c)
        this.fillRect(x - 8, y - 9, 16, 8, 0x08102a)
        this.fillRect(x - 8, y - 8, 4, 4, 0xe6ebf5)
        this.fillRect(x + 4, y - 8, 4, 4, 0xe6ebf5)
        break
      default:
        break
    }
  }

  // ---------------------------------------------------------------- платформа с пушкой

  drawPlatform(engine) {
    const platform = engine.player
    const a = platform.angle * Math.PI / 180
    const px = Config.screen.cx + Math.cos(a) * Config.player.orbitRadius
    const py = Config.screen.cy + Math.sin(a) * Config.player.orbitRadius
    const tx = -Math.sin(a)
    const ty = Math.cos(a)
    const half = platform.width / 2

    const blink = engine.invuln > 0 && Math.floor(engine.invuln / 100) % 2 === 0
    if (!blink) {
      const x1 = px - tx * half
      const y1 = py - ty * half
      const x2 = px + tx * half
      const y2 = py + ty * half
      this.line(x1, y1, x2, y2, 17, 0x172236)
      this.line(x1, y1, x2, y2, 13, 0x8793a8)
      this.line(px - tx * half * 0.78, py - ty * half * 0.78, px + tx * half * 0.78, py + ty * half * 0.78, 5, 0x35d8ff)
      // стыки секций
      this.fillCircle(x1, y1, 7, 0x4a5568)
      this.fillCircle(x2, y2, 7, 0x4a5568)
      // Центральная пушка
      const aim = engine.aimVector()
      this.line(px, py, px + aim.dx * 20, py + aim.dy * 20, 9, 0xaab6c8)
      this.fillCircle(px + aim.dx * 20, py + aim.dy * 20, 4, 0x35d8ff)

      // Две дополнительные пушки на краях корпуса при бонусе увеличения.
      if (platform.edgeCannons) {
        const half = platform.width * 0.39
        const guns = [
          [px - tx * half, py - ty * half],
          [px + tx * half, py + ty * half]
        ]
        guns.forEach((gun) => {
          this.fillCircle(gun[0], gun[1], 7, 0x253954)
          this.fillCircle(gun[0], gun[1], 4, 0x35d8ff)
          this.line(gun[0], gun[1], gun[0] + aim.dx * 17, gun[1] + aim.dy * 17, 6, 0xaab6c8)
          this.fillCircle(gun[0] + aim.dx * 17, gun[1] + aim.dy * 17, 3, 0x7cecff)
        })
      }
      this.fillCircle(px, py, 13, 0x2b3b55)
      this.fillCircle(px, py, 10, 0xb8c4d6)
      this.fillCircle(px, py, 6, 0x39e0ff)
    }
    if (platform.shield > 0) {
      this.ring(px, py, half + 8, 3, 0x56ccf2)
      this.ring(px, py, half + 12, 1, 0x2f7fe6)
    }
  }

  // ---------------------------------------------------------------- HUD

  drawHud(engine) {
    const c = Config.screen.cx
    this.centeredText(engine.score, 45, 30, 0xffffff, c)
    this.text(engine.lives, 150, 65, 28, 0xffffff)

    const lv = String(engine.level)
    const size = 24
    const total = (lv.length + 3) * size * 0.56
    const sx = 332 - total / 2
    this.text(lv, sx, 76, size, 0xffe14a)
    this.text('/10', sx + lv.length * size * 0.56, 76, size, 0xffffff)

    // колонка активных бонусов: иконки — виджеты IMG (см. pages/index/index.js), здесь только таймеры
    const sl = Config.ui.slots
    const keys = Object.keys(engine.activeBonuses).slice(0, sl.max)
    keys.forEach((type, i) => {
      const sec = Math.max(0, Math.ceil((engine.activeBonuses[type] - engine.clock) / 1000))
      const y = sl.y0 + i * sl.step
      this.fillCircle(sl.x + 13, y + 12, 10, 0x050a1c)
      this.centeredText(sec, y + 4, 16, 0xffe66d, sl.x + 13)
    })
  }

  // ---------------------------------------------------------------- кадр

  // Имя оверлея (полноэкранной картинки) для состояния
  static overlayFor(stateName) {
    if (stateName === 'MENU') return 'ui_menu.png'
    if (stateName === 'PAUSED') return 'ui_pause.png'
    if (stateName === 'GAME_OVER') return 'ui_over.png'
    if (stateName === 'VICTORY') return 'ui_victory.png'
    return ''
  }

  render(engine) {
    const st = engine.state.state
    const v = Config.ui.values

    if (STATIC_STATES[st]) {
      // статичный экран: перерисовываем один раз при смене состояния
      const key = st + '|' + engine.score + '|' + engine.saveData.highScore
      if (this.lastStatic === key) return
      this.lastStatic = key
      this.clear()
      if (st === 'MENU') {
        this.centeredText(engine.saveData.highScore, v.menuBest, 26, 0xffe66d)
      } else if (st === 'GAME_OVER' || st === 'VICTORY') {
        this.centeredText(engine.score, v.overScore, 26, 0xffffff)
        this.centeredText(Math.max(engine.saveData.highScore, engine.score), v.overBest, 26, 0xffe66d)
      }
      return
    }
    this.lastStatic = ''
    this.clear()

    engine.blocks.forEach((block) => {
      if (block.alive) this.drawBlock(block)
    })

    engine.enemyShots.forEach((shot) => {
      if (!shot.active) return
      this.fillCircle(shot.x, shot.y, shot.radius + 3, 0x6b1020)
      this.fillCircle(shot.x, shot.y, shot.radius, 0xff4060)
      this.fillCircle(shot.x, shot.y, 2, 0xffd0d8)
    })

    engine.bonuses.forEach((bonus) => {
      if (bonus.active) this.drawPickup(bonus)
    })

    engine.particles.forEach((particle) => {
      if (!particle.active) return
      const r = particle.radius
      if (r < 0.8) return
      this.fillRect(particle.x - r, particle.y - r, r * 2, r * 2, particle.color)
    })

    engine.projectiles.forEach((projectile) => {
      if (!projectile.active) return
      const hot = projectile.powered
      if (Config.ui.fancy) {
        this.line(projectile.x - projectile.dx * 16, projectile.y - projectile.dy * 16, projectile.x, projectile.y,
          hot ? 5 : 3, hot ? 0xb36a10 : 0x1d6fa8)
        this.fillCircle(projectile.x, projectile.y, projectile.radius + 2, hot ? 0xb36a10 : 0x1d6fa8)
      }
      this.fillCircle(projectile.x, projectile.y, projectile.radius, hot ? 0xffdf66 : 0xa8f0ff)
    })

    if (!this.shipCanvas) this.drawPlatform(engine)
    if (!this.widgetHud) this.drawHud(engine)

    if (st === 'LEVEL_COMPLETE') {
      this.fillRect(82, 200, 316, 70, 0x07142e, 18)
      this.centeredText('SECTOR CLEAR', 212, 32, 0x60ff9b)
      this.centeredText('+' + Config.score.level, 244, 20, 0xffe66d)
    }
  }
}
