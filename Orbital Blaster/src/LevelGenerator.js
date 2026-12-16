import Config from './Config'

export default class LevelGenerator {
  constructor(seed) {
    this.seed = seed || 2026
  }

  random() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  generate(level) {
    const n = Math.min(30, 8 + level * 2)
    const blocks = []
    const ringCount = level >= 5 ? 3 : 2

    for (let i = 0; i < n; i++) {
      const ring = i % ringCount
      const countOnRing = Math.ceil(n / ringCount)
      const indexOnRing = Math.floor(i / ringCount)
      const start = 195 + (ring % 2) * 12
      const radius = 62 + ring * 46
      const sweep = 150
      const angle = (start + (indexOnRing / Math.max(1, countOnRing - 1)) * sweep) * Math.PI / 180
      const typeRoll = this.random()
      let type = 'normal'
      if (level >= 4 && typeRoll > 0.9) type = 'explosive'
      else if (level >= 3 && typeRoll > 0.76) type = 'armored'
      else if (level >= 2 && typeRoll > 0.56) type = 'moving'
      else if (this.random() > 0.82) type = 'bonus'

      const hp = type === 'armored' ? Math.min(5, 2 + Math.floor(level / 4)) : type === 'bonus' ? 1 : 1
      blocks.push({
        id: i,
        x: Config.screen.cx + Math.cos(angle) * radius,
        y: Config.screen.cy + Math.sin(angle) * radius,
        baseX: Config.screen.cx + Math.cos(angle) * radius,
        baseY: Config.screen.cy + Math.sin(angle) * radius,
        radius: level >= 7 ? 21 : Config.block.radius,
        hp,
        maxHp: hp,
        type,
        alive: true,
        hitFlash: 0,
        phase: this.random() * Math.PI * 2,
        speed: 0.0005 + level * 0.00008
      })
    }

    return blocks
  }
}
