import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Coins } from 'lucide-react';
import { COTTAGE_ROOMS, COTTAGE_STEPS, roomProgress } from './cottageProgress.js';
import { stationHas } from './stationProgress.js';
import './cottage-rooms.css';

const art = import.meta.glob('./assets/station/cottage/*.webp', { eager: true, query: '?url', import: 'default' });
const artwork = file => art[`./assets/station/cottage/${file}.webp`];
const roomStages = ['before', 'step-1', 'step-2', 'after'];

export const facadeArt = [undefined, artwork('facade-hall'), artwork('facade-hall'), artwork('facade-living')];

function cottageRoomArt(room, stage) {
  return artwork(`${room.id}-${roomStages[stage]}`);
}

function CottageRoomNavigation({ room, onRoom }) {
  return <nav className="cottage-room-nav" aria-label="Комнаты домика">
    {COTTAGE_ROOMS.map(item => <button key={item.id} type="button" className="ghost"
      aria-pressed={room.id === item.id} onClick={() => onRoom(item.id)}>{item.name}</button>)}
  </nav>;
}

function CottageRepairs({ room, station, balance, onAction }) {
  const progress = roomProgress(station, room);
  const pending = room.steps[progress];
  const next = pending && COTTAGE_STEPS.find(step => step.id === pending.id);
  const unlocked = next && stationHas(station, next.requires);
  return <section className="cottage-repairs" aria-label={`Ремонт: ${room.name}`}>
    <div className="cottage-repair-heading">
      <h3>Ремонт комнаты</h3>
      <span role="status">{next ? `${progress} из ${room.steps.length}` : 'Ремонт завершён'}</span>
    </div>
    <ol>
      {room.steps.map((step, index) => <li key={step.id} data-completed={index < progress}>
        <span>{step.name}</span>
        {index < progress ? <small>Готово</small> : step === pending
          ? <button type="button" className="ghost" aria-label={`${step.name}, ${step.cost} монет`} disabled={!unlocked || balance < step.cost}
              onClick={() => onAction({ type: 'repairRoom', id: step.id })}>
              <Coins size={15}/><span>{step.cost} монет</span><span className="cottage-apply-label"> · Сделать</span>
            </button>
          : <small>{step.cost} монет</small>}
      </li>)}
    </ol>
    {next && !unlocked && <p>Сначала закончи предыдущую комнату.</p>}
    {unlocked && balance < next.cost && <p>Не хватает {Math.ceil(next.cost - balance)} монет.</p>}
  </section>;
}

export default function CottageRoom({ room, station, balance, onAction, onRoom, onClose }) {
  const progress = roomProgress(station, room);
  const title = useRef(null);
  useEffect(() => { title.current.focus(); }, [room.id]);
  return <section className="village-arrival" aria-labelledby="cottage-room-title">
    <div className="station-panel-heading">
      <h2 id="cottage-room-title" ref={title} tabIndex={-1}>{room.name}</h2>
      <button type="button" className="ghost" onClick={onClose}><ArrowLeft size={16}/> К домику</button>
    </div>
    <CottageRoomNavigation room={room} onRoom={onRoom}/>
    <div className="village-scene">
      <img className="village-landscape" src={cottageRoomArt(room, progress)} alt={`${room.name}, этап ${progress} из ${room.steps.length}`}/>
    </div>
    <CottageRepairs room={room} station={station} balance={balance} onAction={onAction}/>
  </section>;
}
