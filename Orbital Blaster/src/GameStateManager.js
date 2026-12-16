export default class GameStateManager {
  constructor() {
    this.states = ['MENU', 'READY', 'PLAYING', 'PAUSED', 'LEVEL_COMPLETE', 'GAME_OVER', 'BOSS', 'VICTORY']
    this.state = 'MENU'
  }

  change(next) {
    if (this.states.indexOf(next) >= 0) {
      this.state = next
      return true
    }
    return false
  }
}
