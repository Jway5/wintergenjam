// Screenshots of special situations, staged by reaching into the running match:
// frozen, knocked out, rolled up, a present landing, a goal.
//   [SKY=day] node tools/play.mjs tools/states.mjs
export default async ({ page, sleep }) => {
  const sky = process.env.SKY || 'day';
  const me = '(() => { const m = __app.match; return m.world.byId.get(m.meId); })()';
  const stage = async (name, hero, js, wait = 600, lock = null) => {
    await page.goto(`?solo&hero=${hero}&seed=3&skip=5&sky=${sky}`);
    await page.eval(`{ const m = __app.match, w = m.world, p = ${me}; m.bots.length = 0; w.projectiles.length = 0; w.phase = 'play';
      const foes = w.players.filter((q) => q.team !== p.team), pals = w.players.filter((q) => q.team === p.team && q !== p);
      p.x = -5; p.y = 9; p.invulnT = 0; foes.forEach((q, i) => { q.x = 2 + i * 2.2; q.y = 8 + (i % 2) * 2.4; q.invulnT = 0; }); pals.forEach((q, i) => { q.x = -8 - i * 1.6; q.y = 6.5 + (i % 2) * 3; });
      for (const q of w.players) w.setInput(q.id, { mx: 0, my: 0, ax: q.team ? q.x - 5 : q.x + 5, ay: q.y });
      ${lock ? `__app.renderer.lock = { x: ${lock[0]}, y: ${lock[1]} };` : ''}
      ${js} }`);
    await sleep(wait);
    await page.shot('state_' + name);
  };
  await stage('frozen', 'knut', `w.freeze(foes[0], 120, p); w.freeze(foes[1], 120, p); foes[2].slowT = 200; foes[3].rootT = 200; foes[4].shieldT = 200; foes[4].shieldHp = 30;`, 500, [1, 8]);
  await stage('dead', 'bruno', `w.kill(foes[0], p, 'snow'); w.kill(foes[1], p, 'snow'); w.kill(pals[0], foes[2], 'snow');`, 900, [0, 8]);
  await stage('rolled', 'pip', `const b = w.ball; b.active = true; b.x = -3; b.y = 9; b.vx = 4.5; b.vy = 0; b.r = 1.9; b.lockT = 0; p.y = 12.5; w.rollUp(foes[0]); w.rollUp(foes[2]); w.rollUp(pals[0]);`, +(process.env.ROLLT || 450), [-1, 9.5]);
  await stage('gift', 'hazel', `w.gift.x = 0; w.gift.y = 9; w.gift.t = 34;`, 250, [0, 9]);
  await stage('goal', 'mika', `const b = w.ball; b.active = true; b.x = 25; b.y = 0; b.vx = 10; b.vy = 0; b.lockT = 0; b.lastPusher = m.meId; b.lastTeam = p.team; p.x = 21; p.y = -5; pals.forEach((q, i) => { q.x = 19 + i * 1.5; q.y = 3 + i; });`, 1500, [26, 0]);
  await stage('stealth', 'lumi', `p.stealthT = 150; pals[0].stealthT = 150; foes[0].stealthT = 150;`, 300, [-3, 8]);
};
