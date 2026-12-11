export const COTTAGE_ROOMS = [
  { id: 'hall', name: 'Прихожая', steps: [
    { id: 'hall-webs', name: 'Убрать паутину', cost: 40 },
    { id: 'hall-boxes', name: 'Разобрать коробки', cost: 50 },
    { id: 'hall-floor', name: 'Заменить пол', cost: 60 },
  ] },
  { id: 'attic', name: 'Чердак', steps: [
    { id: 'attic-junk', name: 'Разобрать старый хлам', cost: 45 },
    { id: 'attic-roof', name: 'Заделать дыру в крыше', cost: 65 },
    { id: 'attic-shelves', name: 'Поставить полки и обустроить уголок', cost: 60 },
  ] },
  { id: 'living', name: 'Гостиная', steps: [
    { id: 'living-hearth', name: 'Починить камин', cost: 50 },
    { id: 'living-curtains', name: 'Повесить шторы', cost: 55 },
    { id: 'living-chair', name: 'Поставить кресло', cost: 75 },
  ] },
];

const orderedSteps = COTTAGE_ROOMS.flatMap(room => room.steps);
export const COTTAGE_STEPS = orderedSteps.map((step, index) => ({
  ...step,
  requires: orderedSteps[index - 1]?.id ?? 'pier',
}));
export const CHIMNEY_STEP = {
  id: 'cottage-chimney', name: 'Прочистить дымоход', cost: 80,
};

export function roomProgress(station, room) {
  const firstPending = room.steps.findIndex(step => !Object.hasOwn(station.purchases, step.id));
  return firstPending < 0 ? room.steps.length : firstPending;
}

export function cottageStage(station) {
  const firstPending = COTTAGE_ROOMS.findIndex(room => roomProgress(station, room) < room.steps.length);
  return firstPending < 0 ? COTTAGE_ROOMS.length : firstPending;
}
