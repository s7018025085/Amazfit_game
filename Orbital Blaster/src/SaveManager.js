import Config from './Config'

export default class SaveManager {
  constructor(storage) {
    this.storage = storage
    this.defaults = {
      version: Config.save.version,
      highScore: 0,
      totalScore: 0,
      maxLevel: 1,
      unlockedLevel: 1,
      resumeLevel: 1,
      runScore: 0,
      runDestroyed: 0,
      gamesPlayed: 0,
      blocksDestroyed: 0,
      achievements: [],
      crownSensitivity: Config.player.sensitivity,
      soundEnabled: true,
      vibrationEnabled: true
    }
  }

  load() {
    try {
      const raw = this.storage && this.storage.getItem(Config.save.key)
      if (!raw) return Object.assign({}, this.defaults)
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (!data || data.version !== Config.save.version) return Object.assign({}, this.defaults)
      const merged = Object.assign({}, this.defaults, data)
      // Совместимость с сохранениями v2, где был только maxLevel.
      merged.unlockedLevel = Math.max(1, data.unlockedLevel || data.maxLevel || 1)
      merged.resumeLevel = Math.max(1, data.resumeLevel || data.maxLevel || 1)
      return merged
    } catch (_) {
      return Object.assign({}, this.defaults)
    }
  }

  save(data) {
    try {
      if (this.storage && typeof this.storage.setItem === 'function') {
        this.storage.setItem(Config.save.key, JSON.stringify(Object.assign({}, data, { version: Config.save.version })))
      }
      return true
    } catch (_) {
      return false
    }
  }
}
