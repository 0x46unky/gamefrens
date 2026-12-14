// Node-Test: Computer-Fahrer fahren komplette Rennen ohne Hänger.
const E = require('../js/engine.js');
for (const diff of ['easy', 'normal', 'hard']) {
  for (let seed = 1; seed <= 3; seed++) {
    const race = E.createRace({ entries: [], seed, difficulty: diff });
    let walls = 0, bumps = 0, retire = 0, boosts = 0, dash = 0, pit = 0, maxSlip = 0;
    let t = 0;
    while (!race.cars.every(c => c.finished || c.retired) && t < 60 * 240) {
      E.step(race);
      for (const ev of race.events) {
        if (ev.type === 'wall') walls++; else if (ev.type === 'bump') bumps++;
        else if (ev.type === 'retire') retire++; else if (ev.type === 'boost') boosts++; else if (ev.type === 'dash') dash++;
      }
      race.events.length = 0;
      for (const c of race.cars) if (c.inPit) pit++;
      t++;
    }
    const fin = race.cars.filter(c => c.finished).map(c => c.finishTime).sort((a, b) => a - b);
    const best = Math.min(...race.cars.filter(c => c.bestLap).map(c => c.bestLap));
    console.log(diff, seed, 'fertig', fin.length, 'Zeiten', fin[0] && fin[0].toFixed(1), fin.at(-1) && fin.at(-1).toFixed(1),
      'beste Runde', best.toFixed(2), 'Wand', walls, 'Rempler', bumps, 'aus', retire, 'Boost', boosts, 'Feld', dash,
      'Energie', race.cars.map(c => c.energy | 0).join(','), t >= 60 * 240 ? 'ZEITLIMIT' : '');
  }
}
