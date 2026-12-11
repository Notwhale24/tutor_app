import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Coins, CookingPot, KeyRound, Mail, Route, ScrollText, Trees, X } from 'lucide-react';
import { gardenBalance } from './gardenProgress.js';
import { GRANDFATHER_LETTER, STATION_STEPS, VILLAGE_STEPS, stationHas, stationReady, villageStage } from './stationProgress.js';
import villageArrival from './assets/station/village-arrival.webp';
import villageHouse from './assets/station/village-house.webp';
import villageMill from './assets/station/village-mill.webp';
import villageRestored from './assets/station/village-restored.webp';
import villageKitchen from './assets/station/village-kitchen.webp';
import villageVeranda from './assets/station/village-veranda.webp';
import cinnamonBuns from './assets/station/cinnamon-buns.webp';
import { useVillageLight } from './villageLight.js';
import { CHIMNEY_STEP, COTTAGE_ROOMS, cottageStage } from './cottageProgress.js';
import CottageRoom, { facadeArt } from './CottageRooms.jsx';
import './station-journey.css';

function Letter({ onClose, onContinue }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current.showModal();
    return () => previous?.focus();
  }, []);
  return <dialog ref={dialog} className="station-letter" aria-label="Письмо от дедушки" onCancel={onClose}>
    <button type="button" className="icon-button station-letter-close" aria-label="Закрыть письмо" onClick={onClose}><X size={20}/></button>
    <div className="station-letter-top"><span>ПИСЬМО, КОТОРОЕ ДОЖДАЛОСЬ ТЕБЯ</span><KeyRound size={32}/></div>
    <div className="station-letter-text">{GRANDFATHER_LETTER}</div>
    <button type="button" className="primary" onClick={onContinue}>К старой станции <Route size={17}/></button>
  </dialog>;
}

export default function StationJourney({ garden, onAction, travelling, onTravel, onOverlayChange }) {
  const station = garden.station;
  const [letter, setLetter] = useState(false);
  const [delivery, setDelivery] = useState(false);
  const [name, setName] = useState(station?.name || '');
  const [notice, setNotice] = useState('');
  const balance = gardenBalance(garden);
  const ready = stationReady(station);
  const completed = STATION_STEPS.filter(step => stationHas(station, step.id)).length;
  useEffect(() => { setName(station?.name || ''); }, [station?.name]);
  useEffect(() => {
    onOverlayChange?.(letter || delivery || travelling);
    return () => onOverlayChange?.(false);
  }, [letter, delivery, travelling, onOverlayChange]);
  useEffect(() => {
    if (!delivery) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => { setDelivery(false); setLetter(true); }, reduced ? 100 : 2400);
    return () => clearTimeout(timer);
  }, [delivery]);
  const deliver = () => {
    onAction({ type: 'deliver' });
    setDelivery(true);
  };
  return <section className="station-journey" aria-label="Путешествие в деревню">
    {!station?.read ? <div className="station-discovery">
      <div><span className="garden-eyebrow">НОВАЯ ИСТОРИЯ</span><h3>Кажется, коржик что-то нашёл…</h3><p>Он так торопится к тебе. Интересно, что у него в зубах?</p></div>
      <button type="button" className="primary" disabled={delivery} onClick={station?.delivered ? () => setLetter(true) : deliver}><Mail size={17}/>{delivery ? 'Коржик уже бежит…' : station?.delivered ? 'Открыть письмо' : 'Позвать коржика'}</button>
    </div> : <>
      <div className="station-panel-heading"><div><span className="garden-eyebrow">ДОРОГА К ДЕДУШКИНОМУ ДОМУ</span><h3>{station.name || 'Старая станция'}</h3><p>{ready ? 'Всё готово. Домик у озера ждёт тебя.' : 'Почини станцию и проложи путь в деревню.'}</p></div><button type="button" className="ghost" onClick={() => setLetter(true)}><Mail size={15}/> Письмо дедушки</button></div>
      <div className="station-repairs">{STATION_STEPS.map(step => {
        const owned = stationHas(station, step.id);
        const unlocked = !step.requires || stationHas(station, step.requires);
        const missing = Math.max(0, Math.ceil(step.cost - balance));
        return <article key={step.id} className={`station-repair ${owned ? 'is-restored' : ''}`}>
          <div className="station-repair-icon" aria-hidden="true">{owned ? <Check size={21}/> : step.id === 'railway' ? <Route size={21}/> : <span>{STATION_STEPS.indexOf(step) + 1}</span>}</div>
          <h4>{step.name}</h4><p>{step.description}</p>
          <button type="button" className="ghost" disabled={owned || !unlocked || missing > 0 || travelling} onClick={() => { onAction({ type: 'buy', id: step.id }); setNotice(`${step.name} — готово!`); }}>
            {owned ? <><Check size={14}/> Готово</> : <><Coins size={14}/>{step.cost} · {step.action}</>}
          </button>
          <small>{owned ? 'Останется навсегда' : !unlocked ? `Сначала ${STATION_STEPS.find(item => item.id === step.requires).name.toLowerCase()}` : missing > 0 ? `Ещё ${missing} монет` : 'Можно восстановить'}</small>
        </article>;
      })}</div>
      {stationHas(station, 'sign') && <form className="station-name-form" onSubmit={event => {
        event.preventDefault();
        if (!name.trim()) { setNotice('Придумай название станции'); return; }
        onAction({ type: 'name', name }); setNotice('Название сохранено');
      }}>
        <label htmlFor="station-name">Как назовём станцию?<input id="station-name" value={name} onChange={event => setName(event.target.value)} placeholder="Придумай своё название" maxLength={32} required disabled={travelling}/></label>
        <button type="submit" className="ghost" disabled={!name.trim() || travelling}>Сохранить название</button>
      </form>}
      <div className="station-departure"><span>{completed} из 4 приготовлений завершено{completed === 4 && !station.name ? ' · осталось назвать станцию' : ''}</span>
        {ready && <button type="button" className="primary" disabled={travelling} onClick={onTravel}><Route size={18}/>{travelling ? 'Отправляемся…' : 'Отправиться в деревню'}</button>}
      </div>
      <p className="station-notice" role="status">{notice}</p>
    </>}
    {delivery && <div className="station-delivery" role="status"><div className="corgi-flower-runner"><div className="corgi-flower-dog"/><span className="station-envelope">✉</span></div><p>Коржик принёс тебе письмо!</p></div>}
    {letter && <Letter onClose={() => setLetter(false)} onContinue={() => { onAction({ type: 'read' }); setLetter(false); }}/>}
  </section>;
}

const villageScenes = [
  [villageArrival, 'Дедушкин домик с закрытыми ставнями, старая мельница и озеро'],
  [villageHouse, 'Домик с открытыми ставнями и светом в окнах'],
  [villageMill, 'Починенный домик и мельница с новыми крыльями'],
  [villageRestored, 'Обустроенная деревня с деревянной лодкой у причала'],
];

function Recipe({ onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current.showModal();
    return () => previous?.focus();
  }, []);
  return <dialog ref={dialog} className="station-letter village-recipe" aria-labelledby="recipe-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <button type="button" className="icon-button station-letter-close" aria-label="Закрыть рецепт" onClick={onClose}><X size={20}/></button>
    <h3 id="recipe-title">Дедушкины булочки с корицей</h3>
    <p>Замеси мягкое тесто из 350 г муки, 180 мл тёплого молока, 5 г сухих дрожжей, яйца, 40 г сливочного масла, 2 ложек сахара и щепотки соли. Дай ему подняться около часа.</p>
    <p>Раскатай тесто, смажь 30 г мягкого масла, посыпь 3 ложками сахара и 2 чайными ложками корицы. Сверни рулетом, разрежь на 8 булочек и дай им постоять 25 минут. Выпекай при 180 °C около 20–25 минут, до румяной корочки.</p>
    <blockquote>«Первую булочку съешь тёплой у окна. И не забудь погладить коржика».<br/>Дедушка</blockquote>
  </dialog>;
}

const fireflies = [[58, 63], [61, 58], [65, 60], [68, 55], [72, 60], [76, 57], [59, 70], [67, 67]];

function VillageBakery({ view, station, light, onAction, onRoom, onClose }) {
  const veranda = view === 'veranda';
  const buns = station.buns;
  const [offer, setOffer] = useState(false);
  const title = useRef(null);
  useEffect(() => { title.current.focus(); }, [veranda]);
  return <section className="village-arrival" aria-labelledby="bakery-title">
    <div className="station-panel-heading">
      <h2 id="bakery-title" ref={title} tabIndex={-1}>{veranda ? 'Веранда у озера' : 'Дедушкина кухня'}</h2>
      <button type="button" className="ghost" onClick={onClose}><ArrowLeft size={16}/> К домику</button>
    </div>
    <div className={`village-scene village-bakery ${veranda ? 'village-bakery-veranda' : ''}`}
      data-light={veranda ? light.period : undefined}>
      <img className="village-landscape" src={veranda ? villageVeranda : villageKitchen}
        alt={veranda ? 'Деревянная веранда с видом на озеро' : 'Кухня с каменной печью и льняной скатертью'}/>
      {!veranda && buns === 'kitchen' && <button type="button" className="village-buns" aria-expanded={offer}
        onClick={() => setOffer(!offer)}>
        <img src={cinnamonBuns} alt="Свежие булочки с корицей"/>
      </button>}
      {veranda && buns === 'veranda' && <img className="village-buns" src={cinnamonBuns} alt="Корзинка с булочками на столе"/>}
      {veranda && light.afterDark && <div className="village-lamp-glows" aria-hidden="true">
        <i className="window-glow veranda-lamp-glow"/>
      </div>}
    </div>
    <div className="village-bakery-actions">
      {!veranda && !buns && <button type="button" className="primary" onClick={() => onAction({ type: 'bakeBuns' })}>
        <CookingPot size={17}/> Испечь булочки
      </button>}
      {!veranda && buns === 'kitchen' && (offer
        ? <button type="button" className="primary" onClick={() => {
          onAction({ type: 'serveBuns' });
          onRoom('veranda');
          setOffer(false);
        }}>Отнести на веранду</button>
        : <p role="status">Булочки готовы. Нажми на корзинку на столе.</p>)}
      {!veranda && !offer && <button type="button" className="ghost" onClick={() => onRoom('veranda')}>На веранду</button>}
      {veranda && <>{buns === 'veranda' && <p role="status">Булочки на столе. Можно устроить чаепитие у озера.</p>}
        <button type="button" className="ghost" onClick={() => onRoom('kitchen')}>На кухню</button></>}
    </div>
  </section>;
}

export function VillageArrival({ garden, onAction, onReturn }) {
  const light = useVillageLight();
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [room, setRoom] = useState(null);
  const { station } = garden;
  const stage = villageStage(station);
  const hasPier = stationHas(station, 'pier');
  const hasRecipe = stationHas(station, 'mill');
  const facadeStage = hasPier ? cottageStage(station) : 0;
  const roomsFinished = facadeStage === COTTAGE_ROOMS.length;
  const chimneyClean = roomsFinished && stationHas(station, CHIMNEY_STEP.id);
  const balance = gardenBalance(garden);
  const [image, description] = villageScenes[stage];
  const next = VILLAGE_STEPS[stage];
  const missing = next ? Math.max(0, Math.ceil(next.cost - balance)) : 0;
  if ((room === 'kitchen' || room === 'veranda') && hasRecipe) return <VillageBakery key={room} view={room}
    station={station} light={light} onRoom={setRoom} onAction={onAction} onClose={() => setRoom(null)}/>;
  const selectedRoom = hasPier && COTTAGE_ROOMS.find(item => item.id === room);
  if (selectedRoom) return <CottageRoom room={selectedRoom} station={station} balance={balance}
    onAction={onAction} onRoom={setRoom} onClose={() => setRoom(null)}/>;
  return <section className="village-arrival" aria-label="Дедушкин домик в деревне">
    <div className="station-panel-heading"><div><span className="garden-eyebrow">НОВАЯ ГЛАВА</span><h2>Домик у озера</h2><p>Вы с коржиком добрались. Вот он — дедушкин дом и старая мельница.</p></div><button type="button" className="ghost" onClick={onReturn}><Route size={16}/> Вернуться в сад</button></div>
    <div className="village-scene" data-light={light.period}
      style={{ '--sky-x': `${light.x}%`, '--sky-y': `${light.y}%` }}>
      <img className="village-landscape" src={facadeArt[facadeStage] || image} alt={description}/>
      {roomsFinished && <img className="village-landscape cottage-chimney-background" src={facadeArt[1]} alt=""/>}
      {chimneyClean && <div className="cottage-chimney-smoke" aria-hidden="true"><i/><i/><i/><i/></div>}
      <div className="village-sky-light" aria-hidden="true"/>
      {light.afterDark && <div className="village-lamp-glows" aria-hidden="true">
        {stage > 0 && <>
          <i className="window-glow" style={{ left: '15.5%', top: '47%' }}/>
          <i className="window-glow" style={{ left: '37.5%', top: '47%' }}/>
          <i className="window-glow village-ground-glow" style={{ left: '29%', top: '61%' }}/>
        </>}
        {hasPier && <i className="window-glow village-ground-glow" style={{ left: '82%', top: '76%' }}/>}
      </div>}
      {light.period === 'evening' && hasPier && <div className="village-evening-details" aria-hidden="true">
        <span className="village-reflection" style={{ left: '84%', top: '83%' }}/>
        {fireflies.map(([x, y], index) => <i key={index} style={{ left: `${x}%`, top: `${y}%`, '--delay': `${index * 0.65}s` }}/>)}
      </div>}
    </div>
    {recipeOpen && <Recipe onClose={() => setRecipeOpen(false)}/>}
    {hasRecipe && <nav className="village-house-actions" aria-label="Дедушкин домик">
      <button type="button" className="ghost" onClick={() => setRecipeOpen(true)}><ScrollText size={17}/> Дедушкин рецепт</button>
      <button type="button" className="ghost" onClick={() => setRoom('kitchen')}><CookingPot size={17}/> На кухню</button>
      <button type="button" className="ghost" onClick={() => setRoom('veranda')}><Trees size={17}/> На веранду</button>
    </nav>}
    <div className="village-welcome">
      <KeyRound size={25}/>
      <div aria-live="polite"><h3>{hasPier ? 'Ремонт комнат' : stage === 0 ? 'Ключ подошёл. Теперь ты дома.' : VILLAGE_STEPS[stage - 1].note}</h3>
        {hasPier && <p>{roomsFinished ? 'Все комнаты готовы.' : `Готово комнат: ${facadeStage} из ${COTTAGE_ROOMS.length}`}</p>}
        {missing > 0 && <p>Для следующего улучшения нужно ещё {missing} монет.</p>}
      </div>
      {next && <button type="button" className="ghost" disabled={missing > 0}
        onClick={() => onAction({ type: 'buyVillage', id: next.id })}><Coins size={16}/>{next.cost} · {next.name}</button>}
      {hasPier && <div className="cottage-yard-actions">
        <button type="button" className="ghost" onClick={() => setRoom(COTTAGE_ROOMS[Math.min(facadeStage, COTTAGE_ROOMS.length - 1)].id)}>
          {roomsFinished ? 'Посмотреть комнаты' : 'Зайти в дом'}
        </button>
        {roomsFinished && (chimneyClean ? <p role="status">Из трубы идёт дым.</p> :
          <button type="button" className="ghost" disabled={balance < CHIMNEY_STEP.cost} onClick={() => onAction({ type: 'cleanChimney' })}>
            <Coins size={16}/> {CHIMNEY_STEP.cost} · {CHIMNEY_STEP.name}
          </button>)}
      </div>}
    </div>
  </section>;
}

export function JourneyCurtain() {
  return <div className="journey-curtain" role="status"><Route size={52}/><strong>Едем к домику у озера…</strong><span>Коржик отправляется с тобой.</span></div>;
}
