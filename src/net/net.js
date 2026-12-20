// Multiplayer (placeholder until the network layer is in place).
export class Net {
  constructor(app) { this.app = app; }
  hostLobby() { const s = this.app.settings; return { mode: 'host', code: null, teamSize: s.teamSize, level: s.level, players: [{ id: 1, name: s.name, team: s.team, hero: s.hero, me: true, host: true }] }; }
  host() { this.app.netError('Multiplayer is not available in this build yet.'); }
  join() { this.app.netError('Multiplayer is not available in this build yet.'); }
  pick() {}
  startMatch() {}
  backToLobby() {}
  close() {}
}
