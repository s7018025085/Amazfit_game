import Config from './Config'
import GameStateManager from './GameStateManager'
import LevelGenerator from './LevelGenerator'

const BOSS_LEVEL = 10

// Удаление неактивных элементов «на месте» — без создания нового массива каждый кадр
// (filter() на 4 массивах × 30 кадров/с давал много мусора и паузы сборщика).
function compact(arr) {
  let j = 0
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i]
    if (o.active) {
      if (i !== j) arr[j] = o
      j++
    }
  }
  arr.length = j
}

export default class GameEngine {
  constructor(saveData) {
    this.state = new GameStateManager()
    this.saveData = saveData
    this.level = 1
    this.score = 0
    this.lives = Config.player.lives
    this.destroyed = 0
    this.blocks = []
    this.projectiles = []
    this.enemyShots = []
    this.bonuses = []
    this.particles = []
    this.activeBonuses = {}
    this.clock = 0 // игровое время, мс (не идёт на паузе)
    this.lastFire = 0
    this.lastEnemyFire = 0
    this.levelTimer = 0
    this.invuln = 0
    this.generator = new LevelGenerator(2026 + this.level)
    this.player = { angle: 90, width: 78, shield: 0, edgeCannons: false }
    this.nextProjectileId = 1
  }

  start(level, score, destroyed) {
    this.level = Math.max(1, Math.floor(level || 1))
    this.score = Math.max(0, Math.floor(score || 0))
    this.lives = Config.player.lives
    this.destroyed = Math.max(0, Math.floor(destroyed || 0))
    this.activeBonuses = {}
    this.bonuses = []
    this.clock = 0
    this.lastFire = 0
    this.lastEnemyFire = 0
    this.invuln = 0
    this.particles = []
    this.player = { angle: 90, width: 78, shield: 0, edgeCannons: false }
    this.loadLevel()
    this.state.change('PLAYING')
  }

  loadLevel() {
    this.generator.seed = 2026 + this.level * 7919
    if (this.level === BOSS_LEVEL) {
      const hp = 30
      this.blocks = [{
        id: 0, x: Config.screen.cx, y: 150, baseX: Config.screen.cx, baseY: 150,
        radius: 48, hp, maxHp: hp, type: 'boss', alive: true, hitFlash: 0, phase: 0, speed: 0.0009
      }]
    } else {
      this.blocks = this.generator.generate(this.level)
    }
    this.projectiles = []
    this.enemyShots = []
    this.lastEnemyFire = this.clock
  }

  isBossLevel() {
    return this.level === BOSS_LEVEL
  }

  setPlayerAngle(angle) {
    this.player.angle = Math.max(Config.player.angleMin, Math.min(Config.player.angleMax, angle))
  }

  platformPos() {
    const a = this.player.angle * Math.PI / 180
    return {
      x: Config.screen.cx + Math.cos(a) * Config.player.orbitRadius,
      y: Config.screen.cy + Math.sin(a) * Config.player.orbitRadius
    }
  }

  // Направление выстрела: радиальное направление к центру плюс
  // дополнительный поворот на тот же угол, на который корабль ушёл
  // от нижней позиции (90°). Одна функция используется и для снарядов,
  // и для отрисовки стволов, поэтому визуальное и реальное прицеливание совпадают.
  aimVector() {
    const relativeTurn = this.player.angle - 90
    const aimRad = (this.player.angle + 180 + relativeTurn) * Math.PI / 180
    return { dx: Math.cos(aimRad), dy: Math.sin(aimRad) }
  }

  activateBonus(type) {
    const duration = (Config.bonuses[type] && Config.bonuses[type].duration) || 10000
    const now = this.clock
    this.activeBonuses[type] = Math.min(now + duration, (this.activeBonuses[type] || now) + duration)
    if (type === 'SHIELD') this.player.shield = 1
    if (type === 'WIDE_PLATFORM') { this.player.width = 118; this.player.edgeCannons = true }
    this.score += Config.score.bonus
  }

  updateBonuses(now) {
    Object.keys(this.activeBonuses).forEach((type) => {
      if (this.activeBonuses[type] <= now) {
        delete this.activeBonuses[type]
        if (type === 'WIDE_PLATFORM') { this.player.width = 78; this.player.edgeCannons = false }
        if (type === 'SHIELD') this.player.shield = 0
      }
    })
  }

  fire(now) {
    if (this.state.state !== 'PLAYING') return
    const doubleShot = !!this.activeBonuses.DOUBLE_SHOT
    const powered = !!this.activeBonuses.POWER_CANNON
    const interval = Math.max(190, Config.cannon.fireInterval - this.level * 8)
    if (now - this.lastFire < interval) return
    this.lastFire = now

    const p = this.platformPos()
    const aim = this.aimVector()
    const a = this.player.angle * Math.PI / 180
    const tx = -Math.sin(a)
    const ty = Math.cos(a)
    const origins = [{ x: p.x, y: p.y }]
    if (this.player.edgeCannons) {
      const half = this.player.width * 0.39
      origins.push({ x: p.x - tx * half, y: p.y - ty * half })
      origins.push({ x: p.x + tx * half, y: p.y + ty * half })
    }
    origins.forEach((origin) => {
      this.spawnProjectile(origin.x, origin.y, aim.dx, aim.dy, powered)
      if (doubleShot) {
        this.spawnProjectile(origin.x - aim.dy * 10, origin.y + aim.dx * 10,
          aim.dx - aim.dy * 0.12, aim.dy + aim.dx * 0.12, powered)
      }
    })
  }

  spawnProjectile(x, y, dx, dy, powered) {
    if (this.projectiles.length >= 48) return
    this.projectiles.push({
      id: this.nextProjectileId++, x, y, dx, dy,
      radius: powered ? 7 : Config.cannon.projectileRadius,
      damage: powered ? 2 : 1, powered, active: true
    })
  }

  // Враги стреляют в платформу — без этого проиграть было невозможно
  enemyFire(now) {
    const boss = this.isBossLevel()
    const interval = boss ? 750 : Math.max(900, 2600 - this.level * 150)
    if (now - this.lastEnemyFire < interval) return
    if (this.enemyShots.length >= 10) return
    const alive = this.blocks.filter((b) => b.alive)
    if (alive.length === 0) return
    this.lastEnemyFire = now

    const shooter = alive[Math.floor(Math.random() * alive.length)]
    const target = this.platformPos()
    const dx = target.x - shooter.x
    const dy = target.y - shooter.y
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    this.enemyShots.push({
      x: shooter.x, y: shooter.y, dx: dx / len, dy: dy / len,
      speed: (boss ? 190 : 120) + this.level * 7, radius: 6, active: true
    })
  }

  spawnParticles(x, y, color) {
    for (let i = 0; i < 6 && this.particles.length < 36; i++) {
      const angle = (i / 6) * Math.PI * 2
      this.particles.push({ x, y, dx: Math.cos(angle) * (50 + i * 3), dy: Math.sin(angle) * (50 + i * 3), radius: 3, life: 420, color, active: true })
    }
  }

  distance(a, b) {
    const dx = a.x - b.x
    const dy = a.y - b.y
    return dx * dx + dy * dy
  }

  distanceToPlatformSquared(point, extraRadius) {
    const p = this.platformPos()
    const a = this.player.angle * Math.PI / 180
    const tx = -Math.sin(a)
    const ty = Math.cos(a)
    const half = this.player.width / 2
    const vx = point.x - p.x
    const vy = point.y - p.y
    const projection = Math.max(-half, Math.min(half, vx * tx + vy * ty))
    const dx = vx - projection * tx
    const dy = vy - projection * ty
    const r = extraRadius || 0
    return dx * dx + dy * dy <= (8 + r) * (8 + r)
  }

  updateFallingBonuses(dt, plat) {
    const magnet = !!this.activeBonuses.MAGNET
    this.bonuses.forEach((bonus) => {
      if (!bonus.active) return
      if (magnet) {
        const mx = plat.x - bonus.x
        const my = plat.y - bonus.y
        const ml = Math.sqrt(mx * mx + my * my) || 1
        bonus.x += mx / ml * 115 * dt
        bonus.y += my / ml * 115 * dt
      } else {
        bonus.y += 58 * dt
        bonus.x += bonus.dx * dt
      }
      if (this.distanceToPlatformSquared(bonus, 22)) {
        bonus.active = false
        this.activateBonus(bonus.type)
        this.spawnParticles(bonus.x, bonus.y, 0xffe66d)
      } else if (bonus.y > 470) {
        bonus.active = false
      }
    })
    compact(this.bonuses)
  }

  update(dt) {
    if (this.state.state === 'LEVEL_COMPLETE') {
      this.clock += dt * 1000
      this.updateBonuses(this.clock)
      this.updateFallingBonuses(dt, this.platformPos())
      this.particles.forEach((particle) => {
        particle.x += particle.dx * dt
        particle.y += particle.dy * dt
        particle.life -= dt * 1000
        particle.radius *= 0.985
        if (particle.life <= 0) particle.active = false
      })
      compact(this.particles)
      this.levelTimer -= dt * 1000
      if (this.levelTimer <= 0) {
        this.level++
        this.loadLevel()
        this.state.change('PLAYING')
      }
      return
    }
    if (this.state.state !== 'PLAYING') return

    this.clock += dt * 1000
    const now = this.clock
    this.invuln = Math.max(0, this.invuln - dt * 1000)
    this.updateBonuses(now)
    this.fire(now)
    this.enemyFire(now)

    this.blocks.forEach((block) => {
      if (!block.alive) return
      if (block.type === 'moving') {
        block.x = block.baseX + Math.cos(now * block.speed + block.phase) * 18
        block.y = block.baseY + Math.sin(now * block.speed + block.phase) * 18
      } else if (block.type === 'boss') {
        block.x = block.baseX + Math.cos(now * block.speed) * 70
      }
    })

    this.projectiles.forEach((projectile) => {
      if (!projectile.active) return
      projectile.x += projectile.dx * Config.cannon.projectileSpeed * dt
      projectile.y += projectile.dy * Config.cannon.projectileSpeed * dt
      const dx = projectile.x - Config.screen.cx
      const dy = projectile.y - Config.screen.cy
      if (dx * dx + dy * dy > 240 * 240) projectile.active = false
      for (let i = 0; i < this.blocks.length; i++) {
        const block = this.blocks[i]
        if (!block.alive) continue
        const rr = projectile.radius + block.radius
        if (this.distance(projectile, block) < rr * rr) {
          projectile.active = false
          block.hp -= projectile.damage
          block.hitFlash = 120
          if (block.hp <= 0) this.destroyBlock(block)
          break
        }
      }
    })
    compact(this.projectiles)

    const plat = this.platformPos()
    this.enemyShots.forEach((shot) => {
      shot.x += shot.dx * shot.speed * dt
      shot.y += shot.dy * shot.speed * dt
      if (this.distanceToPlatformSquared(shot, shot.radius)) {
        shot.active = false
        this.spawnParticles(shot.x, shot.y, 0xff6b77)
        this.loseLife()
        return
      }
      const dx = shot.x - Config.screen.cx
      const dy = shot.y - Config.screen.cy
      if (dx * dx + dy * dy > 250 * 250) shot.active = false
    })
    compact(this.enemyShots)
    if (this.state.state !== 'PLAYING') return

    this.updateFallingBonuses(dt, plat)

    this.particles.forEach((particle) => {
      particle.x += particle.dx * dt
      particle.y += particle.dy * dt
      particle.life -= dt * 1000
      particle.radius *= 0.985
      if (particle.life <= 0) particle.active = false
    })
    compact(this.particles)

    if (this.blocks.every((block) => !block.alive)) {
      this.score += Config.score.level
      this.enemyShots = []
      if (this.level >= BOSS_LEVEL) {
        this.state.change('VICTORY')
      } else {
        this.levelTimer = 900
        this.state.change('LEVEL_COMPLETE')
      }
    }
  }

  destroyBlock(block) {
    const queue = [block]
    while (queue.length) {
      const current = queue.shift()
      if (!current || !current.alive) continue
      current.alive = false
      this.destroyed++
      this.score += Config.score.block * current.maxHp
      this.spawnParticles(current.x, current.y, current.type === 'explosive' ? 0xff4d77 : 0x28d7ff)
      const chance = current.type === 'bonus' ? 0.55 : Config.block.bonusChance
      if (Math.random() < chance) this.spawnBonus(current.x, current.y)
      if (current.type === 'explosive') {
        this.blocks.forEach((other) => {
          if (!other.alive || other === current) return
          if (this.distance(current, other) < 85 * 85) {
            other.hp--
            other.hitFlash = 120
            if (other.hp <= 0) queue.push(other)
          }
        })
      }
    }
  }

  spawnBonus(x, y) {
    if (this.bonuses.length >= 10) return
    const types = ['DOUBLE_SHOT', 'POWER_CANNON', 'WIDE_PLATFORM', 'SHIELD', 'MAGNET']
    const weights = types.map((type) => Config.bonuses[type].weight)
    let roll = Math.random() * weights.reduce((a, b) => a + b, 0)
    let type = types[0]
    for (let i = 0; i < types.length; i++) {
      roll -= weights[i]
      if (roll <= 0) {
        type = types[i]
        break
      }
    }
    this.bonuses.push({ type, x, y, dx: (Math.random() - 0.5) * 18, active: true })
  }

  // Статистика сохраняется один раз в pages/index/index.js, здесь только логика жизней
  loseLife() {
    if (this.invuln > 0) return
    if (this.player.shield > 0) {
      this.player.shield = 0
      delete this.activeBonuses.SHIELD
      this.invuln = 1000
      return
    }
    this.lives--
    this.invuln = 1500
    if (this.lives <= 0) this.state.change('GAME_OVER')
  }
}
