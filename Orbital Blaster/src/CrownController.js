import { onDigitalCrown, offDigitalCrown, onKey, KEY_UP, KEY_DOWN, KEY_EVENT_RELEASE } from '@zos/interaction'
import Config from './Config'

// Минимальный и максимальный шаг платформы (в градусах) за одно событие коронки.
// Мин. шаг нужен, чтобы платформа двигалась, даже если коронка присылает
// очень маленькие значения (раньше шаг был ~0.25° и движения почти не было видно).
const MIN_STEP = 3
const MAX_STEP = 12

// Шаг платформы при вращении коронки, пришедшем как нажатия KEY_UP / KEY_DOWN
const KEY_STEP = 7
// Если платформа двигается в обратную сторону — поставьте true
const INVERT_KEYS = false

export default class CrownController {
  constructor() {
    this.angle = 90
    this.sensitivity = Config.player.sensitivity
    this.registered = false
    this.error = ''
    this.events = 0
    this.lastRaw = 0
    this.onDebug = null
    this.keyEvents = 0
    this.lastKey = ''
    this.registerCount = 0
    this.history = []
  }

  start(callback) {
    this.callback = callback
    this.register()
    // Диагностика: считаем нажатия физических кнопок (чтобы понять, видит ли приложение кнопки вообще)
    try {
      onKey({
        callback: (key, keyEvent) => {
          this.keyEvents++
          this.lastKey = key + '/' + keyEvent
          let handled = false
          if ((key === KEY_UP || key === KEY_DOWN) && keyEvent !== KEY_EVENT_RELEASE) {
            let dir = key === KEY_UP ? -1 : 1
            if (INVERT_KEYS) dir = -dir
            this.nudge(dir * KEY_STEP)
            handled = true
          }
          if (this.onDebug) this.onDebug()
          return handled
        }
      })
    } catch (e) {
      this.error = 'onKey: ' + (e && e.message ? e.message : String(e))
    }
    // Повторная регистрация коронки через небольшую паузу: на части прошивок
    // первая регистрация во время построения страницы теряется.
    setTimeout(() => this.register(), 400)
    setTimeout(() => this.register(), 1500)
  }

  register() {
    try {
      try { offDigitalCrown() } catch (_) {}
      onDigitalCrown({
        callback: (key, degree) => {
          this.handle(key, degree)
          return true
        }
      })
      this.registered = true
      this.registerCount++
    } catch (e) {
      this.registered = false
      this.error = e && e.message ? e.message : String(e)
      console.log('[OrbitalBlaster] onDigitalCrown failed: ' + this.error)
    }
    if (this.onDebug) this.onDebug()
  }

  nudge(deltaAngle) {
    this.angle = Math.max(Config.player.angleMin, Math.min(Config.player.angleMax, this.angle + deltaAngle))
    if (this.callback) this.callback(this.angle)
  }

  handle(key, degree) {
    let delta = 0
    if (typeof degree === 'number') delta = degree
    else if (key && typeof key.degree === 'number') delta = key.degree
    else if (key && typeof key.delta === 'number') delta = key.delta
    else if (key && typeof key.rotation === 'number') delta = key.rotation

    this.events++
    this.lastRaw = delta
    this.history.push(Math.round(delta))
    if (this.history.length > 5) this.history.shift()
    if (this.onDebug) {
      const t = Date.now()
      if (t - (this.lastDebug || 0) > 250) { this.lastDebug = t; this.onDebug() }
    }

    if (!delta) return

    const sign = delta > 0 ? 1 : -1
    const step = Math.max(MIN_STEP, Math.min(MAX_STEP, Math.abs(delta) * this.sensitivity))
    this.angle += sign * step
    if (this.angle < Config.player.angleMin) this.angle = Config.player.angleMin
    if (this.angle > Config.player.angleMax) this.angle = Config.player.angleMax
    if (this.callback) this.callback(this.angle)
  }

  setSensitivity(value) {
    this.sensitivity = Math.max(0.05, Math.min(1, value || Config.player.sensitivity))
  }

  setAngle(angle) {
    this.angle = Math.max(Config.player.angleMin, Math.min(Config.player.angleMax, angle))
  }
}
