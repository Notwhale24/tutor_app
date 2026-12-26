import React, { useEffect, useRef } from 'react';
import { Coins, TreePine, X } from 'lucide-react';
import { WINTER_STEPS } from './stationProgress.js';
import fir from './assets/station/winter/fir.webp';
import ruby from './assets/station/winter/ruby.webp';
import gold from './assets/station/winter/gold.webp';
import teal from './assets/station/winter/teal.webp';
import star from './assets/station/winter/star.webp';
import './winter-tree.css';

// Coordinates follow the branches in the 601 × 820 fir illustration.
const ornaments = [
  { art: ruby, points: [[251, 164], [366, 294], [177, 402], [444, 534], [251, 595], [97, 691], [411, 704]] },
  { art: gold, points: [[331, 205], [201, 309], [408, 400], [277, 470], [137, 541], [484, 651], [314, 707]] },
  { art: teal, points: [[289, 265], [306, 367], [224, 514], [373, 588], [179, 671], [532, 705], [346, 489]] },
];

const strands = [
  [228, 145, 312, 242, 368, 167, 6],
  [159, 265, 299, 395, 437, 293, 10],
  [114, 391, 300, 555, 494, 431, 13],
  [78, 522, 300, 680, 529, 546, 16],
  [47, 643, 314, 816, 563, 666, 19],
];

function TreeLights() {
  return <g className="winter-tree-lights">
    {strands.map(([x, y, cx, cy, endX, endY, count]) => <g key={y}>
      <path d={`M${x},${y} Q${cx},${cy} ${endX},${endY}`} stroke="#69512e" strokeWidth="3" fill="none"/>
      {Array.from({ length: count }, (_, index) => {
        const t = index / (count - 1);
        const u = 1 - t;
        const left = u * u * x + 2 * t * u * cx + t * t * endX;
        const top = u * u * y + 2 * t * u * cy + t * t * endY;
        return <circle key={index} cx={left} cy={top} r="5.6" fill="#fff9cd" stroke="#ffd04b" strokeWidth="2"/>;
      })}
    </g>)}
  </g>;
}

export function VillageTree({ stage }) {
  return <svg className="winter-fir" viewBox="0 0 601 820" aria-hidden="true">
    <image href={fir} width="601" height="820"/>
    {stage >= 5 && <TreeLights/>}
    {ornaments.slice(0, stage - 1).map(({ art, points }) =>
      <g key={art} className="winter-baubles">
        {points.map(([x, y]) => <image key={x} href={art} x={x - 23} y={y - 30} width="46" height="57"/>)}
      </g>)}
    {stage === WINTER_STEPS.length && <image className="winter-topper" href={star} x="235" y="-93" width="125" height="125"/>}
  </svg>;
}

function TreePurchase({ stage, balance, onAction }) {
  const next = WINTER_STEPS[stage];
  const total = WINTER_STEPS.length - 1;
  const missing = next ? Math.max(0, Math.ceil(next.cost - balance)) : 0;
  return <div className="winter-purchase">
    <div aria-live="polite">
      <h3>{next ? 'Ёлка у дома' : 'Ёлка наряжена!'}</h3>
      <p>{stage === 0 ? 'Поставь ёлку у крыльца' : `Украшения · ${stage - 1} из ${total}`}
        {missing > 0 && ` · Не хватает ${missing} монет`}</p>
    </div>
    {next && <button type="button" className="primary" disabled={missing > 0}
      onClick={() => onAction({ type: 'buyWinter', id: next.id })}>
      <Coins size={16}/> {next.cost} · {next.name}
    </button>}
  </div>;
}

function TreeDetail({ scene, stage, balance, onAction, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="winter-detail" aria-label="Ёлка у дома" onCancel={onClose}>
    <div className="winter-closeup">
      <img src={scene} alt=""/>
      <VillageTree stage={stage}/>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть ёлку"><X size={19}/></button>
    </div>
    <div className="winter-detail-footer">
      <span className="garden-coins"><Coins size={15}/>{balance}</span>
      <TreePurchase stage={stage} balance={balance} onAction={onAction}/>
    </div>
  </dialog>;
}

export function WinterShop({ stage, balance, onAction, scene, open, onOpen, onClose }) {
  return <>
    <div className="winter-shop">
      <TreePine size={26} aria-hidden="true"/>
      <TreePurchase stage={stage} balance={balance} onAction={onAction}/>
      {stage === WINTER_STEPS.length && <button type="button" className="ghost" onClick={onOpen}>Рассмотреть</button>}
    </div>
    {open && <TreeDetail scene={scene} stage={stage} balance={balance} onAction={onAction} onClose={onClose}/>}
  </>;
}
