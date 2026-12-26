import { CHIMNEY_STEP, COTTAGE_STEPS } from './cottageProgress.js';

export const STATION_STEPS = [
  { id: 'roof', name: 'Крыша', action: 'Починить крышу', cost: 90, description: 'Новая черепица и крепкий навес над платформой.' },
  { id: 'walls', name: 'Стены', action: 'Восстановить стены', cost: 65, requires: 'roof', description: 'Тёплые стены, зелёные ставни и цветы у окна.' },
  { id: 'sign', name: 'Вывеска', action: 'Обновить вывеску', cost: 35, requires: 'walls', description: 'Новая деревянная табличка для твоего названия.' },
  { id: 'railway', name: 'Железная дорога', action: 'Проложить дорогу', cost: 110, requires: 'sign', description: 'Рельсы, мост через реку и путь за дальний холм.' },
];
export const VILLAGE_STEPS = [
  { id: 'cottage', name: 'Починить домик', cost: 140, note: 'В окнах опять горит свет.' },
  { id: 'mill', name: 'Восстановить мельницу', cost: 180, requires: 'cottage', note: 'Под новыми крыльями нашёлся дедушкин рецепт булочек.' },
  { id: 'pier', name: 'Обустроить причал', cost: 130, requires: 'mill', note: 'У причала теперь ждёт деревянная лодочка.' },
];
export const villageStage = station => VILLAGE_STEPS.filter(step => stationHas(station, step.id)).length;

export const WINTER_STEPS = [
  { id: 'winter-fir', name: 'Купить ёлку', cost: 60 },
  { id: 'winter-ruby', name: 'Красные шары', cost: 30 },
  { id: 'winter-gold', name: 'Золотые шары', cost: 35 },
  { id: 'winter-teal', name: 'Шары со снежинками', cost: 40 },
  { id: 'winter-garland', name: 'Гирлянда', cost: 65 },
  { id: 'winter-star', name: 'Звезда на верхушку', cost: 70 },
];

export function winterProgress(station) {
  const pending = WINTER_STEPS.findIndex(step => !stationHas(station, step.id));
  return pending < 0 ? WINTER_STEPS.length : pending;
}

export const GRANDFATHER_LETTER = `Внученька!

Оставляю тебе наш домик у озера и старую мельницу. Домик немного заскучал, мельница давно не крутилась, а в саду всё растёт как вздумается. Думаю, вы с коржиком быстро наведёте там порядок.

Добраться можно на старом поезде. Только станцию придётся привести в чувство — крыша прохудилась, краска облезла, да и вывеска едва держится.

Ключ от дома в конверте. А рецепт тех самых булочек где-то на мельнице. Найдёшь — испеки парочку и за меня.

Обнимаю,
твой дедушка.

P. S. Коржику за доставку полагается вкусняшка. Мы с ним договорились)`;

export function normalizeStation(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    delivered: source.delivered === true,
    read: source.read === true,
    name: typeof source.name === 'string' ? source.name.trim().slice(0, 32) : '',
    purchases: Object.fromEntries([...STATION_STEPS, ...VILLAGE_STEPS, ...COTTAGE_STEPS, CHIMNEY_STEP, ...WINTER_STEPS].filter(step => Number.isFinite(source.purchases?.[step.id]) && source.purchases[step.id] >= 0)
      .map(step => [step.id, source.purchases[step.id]])),
    visited: source.visited === true,
    buns: source.buns === 'kitchen' || source.buns === 'veranda' ? source.buns : null,
  };
}

export const stationHas = (station, id) => Object.hasOwn(station?.purchases || {}, id);
export const stationSpent = station => Object.values(normalizeStation(station).purchases).reduce((sum, cost) => sum + cost, 0);
export const stationReady = station => !!station?.read && !!station.name && STATION_STEPS.every(step => stationHas(station, step.id));
export const stationArtworkStage = station => stationHas(station, 'sign') ? 3 : stationHas(station, 'walls') ? 2 : stationHas(station, 'roof') ? 1 : 0;
