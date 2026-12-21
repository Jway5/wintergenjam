// Screenshots of single abilities: HEROES=bucky,greta [SKY=day] [AB=extra|special|both] node tools/play.mjs tools/kit.mjs
export default async ({ page, sleep }) => {
  const me = '(() => { const m = __app.match; return m.world.byId.get(m.meId); })()';
  const ab = process.env.AB || 'both';
  for (const h of (process.env.HEROES || 'pip').split(',')) {
    await page.goto(`?solo&hero=${h}&seed=3&skip=5&sky=${process.env.SKY || 'day'}`);
    await page.eval(`{ const p = ${me}; p.x = -6; p.y = 8; p.invulnT = 9999; }`);
    await page.move(1050, 420); await sleep(150);
    if (ab !== 'extra') { await page.click(1050, 420, 'right', 60); await sleep(+(process.env.T1 || 350)); await page.shot('kit_' + h + '_special'); }
    if (ab !== 'special') { await page.press('Space'); await sleep(+(process.env.T2 || 900)); await page.shot('kit_' + h + '_extra'); }
  }
};
