import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeGarden, gardenBalance, updateStation, buyDecoration, rewardLessons } from '../src/gardenProgress.js';
import { STATION_STEPS, VILLAGE_STEPS, WINTER_STEPS, winterProgress, stationReady, GRANDFATHER_LETTER, stationArtworkStage, villageStage } from '../src/stationProgress.js';
import { CHIMNEY_STEP, COTTAGE_STEPS, cottageStage } from '../src/cottageProgress.js';

const saved = () => initializeGarden({ version: 2, rewarded: ['old'], rewards: { old: 1000 }, owned: ['flowers'], plantedAt: { flowers: 1 }, celebrated: ['2026-11-23'] }, []);
const act = (g, type, extra = {}) => updateStation(g, { type, ...extra });
const opened = () => act(act(saved(), 'deliver'), 'read');

test('a tree and five decorations are separate purchases, in order, even before the pier', () => {
  let garden = opened();
  const buy = id => act(garden, 'buyWinter', { id });
  assert.equal(buy('winter-fir'), garden);
  for (const step of STATION_STEPS) garden = act(garden, 'buy', { id: step.id });
  garden = act(garden, 'name', { name: 'Ёлкино' });
  assert.equal(buy('winter-fir'), garden);
  garden = act(garden, 'visit');
  const start = gardenBalance(garden);
  assert.equal(WINTER_STEPS.length, 6);
  for (const [index, step] of WINTER_STEPS.entries()) {
    if (index < 5) assert.equal(buy(WINTER_STEPS[index + 1].id), garden);
    const balance = gardenBalance(garden);
    garden = buy(step.id);
    assert.equal(gardenBalance(garden), balance - step.cost);
    assert.equal(buy(step.id), garden);
    garden = initializeGarden(JSON.parse(JSON.stringify(garden)), []);
    assert.equal(winterProgress(garden.station), index + 1);
    assert.equal(villageStage(garden.station), 0);
  }
  assert.equal(gardenBalance(garden), start - 300);
  const previousSave = JSON.parse(JSON.stringify(garden));
  previousSave.station.purchases['winter-garland'] = 55;
  previousSave.station.purchases['winter-star'] = 60;
  assert.equal(gardenBalance(initializeGarden(previousSave, [])), start - 280);
  assert.equal(buy('winter-star'), garden);
  assert.equal(act(garden, 'buyVillage', { id: 'cottage' }).station.purchases.cottage, 140);
});

test('a village saved before the pier keeps its 40 coins, existing purchases and buns', () => {
  const purchases = { roof: 90, walls: 65, sign: 35, railway: 110, cottage: 140, mill: 180 };
  const garden = initializeGarden({
    version: 2, rewarded: ['old'], rewards: { old: 690 }, owned: ['flowers'],
    station: { read: true, visited: true, name: 'Ромашково', purchases, buns: 'veranda' },
  }, []);
  assert.equal(gardenBalance(garden), 40);
  assert.equal(act(garden, 'buyWinter', { id: 'winter-fir' }), garden);
  assert.deepEqual(garden.station.purchases, purchases);
  assert.equal(garden.station.buns, 'veranda');
  assert.equal(villageStage(garden.station), 2);
  assert.equal(act(garden, 'buyVillage', { id: 'pier' }), garden);
  assert.equal(act(garden, 'repairRoom', { id: COTTAGE_STEPS[0].id }), garden);
});

test('cottage repairs unlock after the pier, save every step and charge each purchase once', () => {
  let garden = opened();
  garden = { ...garden, rewards: { old: 1450 } };
  for (const step of STATION_STEPS) garden = act(garden, 'buy', { id: step.id });
  garden = act(garden, 'name', { name: 'Ромашково' });
  garden = act(garden, 'visit');
  for (const step of VILLAGE_STEPS) {
    assert.equal(act(garden, 'repairRoom', { id: COTTAGE_STEPS[0].id }), garden);
    garden = act(garden, 'buyVillage', { id: step.id });
  }
  assert.equal(act(garden, 'repairRoom', { id: COTTAGE_STEPS[3].id }), garden);
  const startingBalance = gardenBalance(garden);
  const poorGarden = { ...garden, rewards: { old: 819 } };
  assert.equal(act(poorGarden, 'repairRoom', { id: COTTAGE_STEPS[0].id }), poorGarden);
  garden = act(garden, 'bakeBuns');
  garden = act(garden, 'serveBuns');
  for (const [index, step] of COTTAGE_STEPS.entries()) {
    assert.equal(act(garden, 'cleanChimney'), garden);
    const balance = gardenBalance(garden);
    garden = act(garden, 'repairRoom', { id: step.id });
    assert.equal(gardenBalance(garden), balance - step.cost);
    assert.equal(act(garden, 'repairRoom', { id: step.id }), garden);
    garden = initializeGarden(JSON.parse(JSON.stringify(garden)), []);
    assert.equal(cottageStage(garden.station), Math.floor((index + 1) / 3));
  }
  assert.equal(gardenBalance(garden), startingBalance - 500);
  const nearlyBroke = { ...garden, rewards: { old: 1359 } };
  assert.equal(act(nearlyBroke, 'cleanChimney'), nearlyBroke);
  garden = act(garden, 'cleanChimney');
  assert.equal(gardenBalance(garden), startingBalance - 580);
  assert.equal(act(garden, 'cleanChimney'), garden);
  garden = initializeGarden(JSON.parse(JSON.stringify(garden)), []);
  assert.equal(garden.station.purchases[CHIMNEY_STEP.id], CHIMNEY_STEP.cost);
  assert.equal(garden.station.buns, 'veranda');
  assert.equal(villageStage(garden.station), 3);
});

test('old save preserves money, purchases, growth and celebrations while station starts empty', () => {
  const garden = saved();
  assert.equal(gardenBalance(garden), 970);
  assert.deepEqual(garden.owned, ['flowers']);
  assert.equal(garden.plantedAt.flowers, 1);
  assert.deepEqual(garden.celebrated, ['2026-11-23']);
  assert.equal(garden.station.delivered, false);
  assert.equal(stationReady(garden.station), false);
  assert.deepEqual(initializeGarden(JSON.parse(JSON.stringify(garden)), []), garden);
});
test('letter gates repairs, repair dependencies prevent skipping, repeated clicks charge only once', () => {
  let g = saved();
  assert.equal(act(g, 'buy', { id: 'roof' }), g);
  assert.equal(act(g, 'read'), g);
  g = act(act(g, 'deliver'), 'read');
  assert.equal(act(g, 'buy', { id: 'railway' }), g);
  g = act(g, 'buy', { id: 'roof' });
  assert.equal(gardenBalance(g), 880);
  assert.equal(stationArtworkStage(g.station), 1);
  assert.equal(act(g, 'buy', { id: 'roof' }), g);
});
test('station and garden share balance, insufficient funds and replay cannot create coins', () => {
  let g = opened();
  g = { ...g, rewards: { old: 100 } };
  assert.equal(gardenBalance(g), 70);
  assert.equal(act(g, 'buy', { id: 'roof' }), g);
  g = rewardLessons(g, [{ id: 'new', status: 'completed', duration: 60 }]);
  g = act(g, 'buy', { id: 'roof' });
  assert.equal(gardenBalance(g), 0);
  assert.equal(buyDecoration(g, 'tulips'), g);
  assert.equal(rewardLessons(g, [{ id: 'new', status: 'completed' }]), g);
});
test('all preparations plus saved name unlock free travel, repeat visits keep balance', () => {
  let g = opened();
  assert.equal(act(g, 'visit'), g);
  for (const step of STATION_STEPS) g = act(g, 'buy', { id: step.id });
  assert.equal(stationReady(g.station), false);
  assert.equal(act(g, 'name', { name: '   ' }), g);
  g = act(g, 'name', { name: '  Ромашки  ' });
  assert.equal(g.station.name, 'Ромашки');
  assert.equal(stationReady(g.station), true);
  const before = gardenBalance(g);
  g = act(g, 'visit');
  assert.equal(g.station.visited, true);
  assert.equal(gardenBalance(g), before);
  assert.equal(act(g, 'visit'), g);
  assert.deepEqual(initializeGarden(JSON.parse(JSON.stringify(g)), []), g);
});
test('receipt amounts survive price-independent reload, names remain plain text and bounded', () => {
  let g = opened();
  for (const step of STATION_STEPS) g = act(g, 'buy', { id: step.id });
  g = act(g, 'name', { name: '<script>текст</script>'.repeat(3) });
  assert.equal(g.station.name.length, 32);
  const restored = initializeGarden(JSON.parse(JSON.stringify(g)), []);
  assert.equal(gardenBalance(restored), 670);
  assert.equal(stationArtworkStage(restored.station), 3);
});
test('the approved letter keeps wording and the delivery postscript', () => {
  assert.ok(GRANDFATHER_LETTER.includes('Думаю, вы с коржиком быстро наведёте там порядок.'));
  assert.ok(GRANDFATHER_LETTER.endsWith('P. S. Коржику за доставку полагается вкусняшка. Мы с ним договорились)'));
});

test('village repairs require arrival and preserve the original garden and balance after reload', () => {
  let garden = opened();
  for (const step of STATION_STEPS) garden = act(garden, 'buy', { id: step.id });
  garden = act(garden, 'name', { name: 'Ромашково' });
  assert.equal(gardenBalance(garden), 670);
  assert.equal(act(garden, 'buyVillage', { id: 'cottage' }), garden);
  garden = act(garden, 'visit');
  assert.equal(act(garden, 'buyVillage', { id: 'pier' }), garden);
  for (const step of VILLAGE_STEPS) {
    garden = act(garden, 'buyVillage', { id: step.id });
    assert.equal(act(garden, 'buyVillage', { id: step.id }), garden);
    garden = initializeGarden(JSON.parse(JSON.stringify(garden)), []);
  }
  assert.equal(villageStage(garden.station), 3);
  assert.equal(gardenBalance(garden), 220);
  assert.deepEqual(garden.owned, ['flowers']);
  assert.equal(garden.station.name, 'Ромашково');
});

test('buns are free, unlock with the mill and keep their location after a save', () => {
  let garden = opened();
  for (const step of STATION_STEPS) garden = act(garden, 'buy', { id: step.id });
  garden = act(garden, 'visit');
  assert.equal(act(garden, 'bakeBuns'), garden);
  garden = act(garden, 'name', { name: 'Ромашково' });
  garden = act(garden, 'visit');
  assert.equal(act(garden, 'bakeBuns'), garden);
  for (const id of ['cottage', 'mill']) garden = act(garden, 'buyVillage', { id });
  const balance = gardenBalance(garden);
  assert.equal(act(garden, 'serveBuns'), garden);
  garden = act(garden, 'bakeBuns');
  assert.equal(gardenBalance(garden), balance);
  assert.equal(act(garden, 'bakeBuns'), garden);
  garden = initializeGarden(JSON.parse(JSON.stringify(garden)), []);
  assert.equal(garden.station.buns, 'kitchen');
  garden = act(garden, 'serveBuns');
  assert.equal(gardenBalance(garden), balance);
  assert.equal(act(garden, 'serveBuns'), garden);
  assert.equal(initializeGarden(JSON.parse(JSON.stringify(garden)), []).station.buns, 'veranda');
});
