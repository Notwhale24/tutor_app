import React, { useId } from 'react';
import { DECORATIONS, decorationVisible } from './gardenProgress.js';
import { isCompleteGarden, plantArtwork } from './gardenArtwork.js';
import lightsIcon from './assets/garden/lights.webp';
import RailwayScenery from './RailwayScenery.jsx';
import { stationHas } from './stationProgress.js';
import { useVillageLight } from './villageLight.js';

const assets = import.meta.glob('./assets/garden/integrated/*.webp', { eager: true, query: '?url', import: 'default' });
const plants = new Set(['apple', 'pear', 'cherry', 'flowers', 'tulips']);
export const gardenAsset = name => name === 'lights' ? lightsIcon : assets[`./assets/garden/integrated/${name === 'river' ? 'meadow-river' : plants.has(name) ? `${name}-3` : name}.webp`];

function Artwork({ name, x = 0, y = 0, width = 1760, height = 896, ...props }) {
  return <image href={gardenAsset(name)} x={x} y={y} width={width} height={height} preserveAspectRatio="xMidYMax meet" {...props}/>;
}

function Plant({ garden, id, x, y, width, height }) {
  if (!decorationVisible(garden, id)) return null;
  const { asset, scale, level } = plantArtwork(garden, id);
  return <g data-decoration={id} data-growth-stage={level}>
    <Artwork name={asset} x={x + width * (1 - scale) / 2} y={y + height * (1 - scale)} width={width * scale} height={height * scale}/>
  </g>;
}

const anchors = [
  { id: 'apple', x: 244, y: 200, ground: 450 },
  { id: 'cherry', x: 727, y: 198, ground: 480 },
  { id: 'pear', x: 1372, y: 230, ground: 500 },
];

const garlandSpans = [[anchors[0], { x: 480, y: 340 }, anchors[1], 11], [anchors[1], { x: 1050, y: 380 }, anchors[2], 15]];
const garlandBulbs = garlandSpans.flatMap(([a, c, b, count]) => Array.from({ length: count }, (_, i) => {
  const t = (i + 0.4) / count, u = 1 - t;
  return [u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y + 16];
}));
// The two full garden illustrations share the same painted garland.
const paintedBulbs = [[248,205],[288,219],[322,235],[358,249],[392,263],[429,268],
  [476,264],[521,251],[549,242],[588,229],[615,218],[641,207],[686,216],[714,231],
  [758,239],[806,249],[846,263],[898,276],[951,285],[1007,291],[1068,295],
  [1125,292],[1184,285],[1232,278],[1288,269],[1335,257],[1375,238],[1422,219]];

// Glass centers and the patches of grass below the two lanterns.
const gardenLanterns = [[100, 352, 83, 552], [1717, 397, 1688, 602]];
const paintedLanterns = [[88, 350, 60, 545], [1678, 360, 1705, 568]];
const platformLanterns = [[880, 457], [986, 457], [1118, 448]];

function GardenLightPools({ glowId, period, lanterns, bulbs, stationNight, facadeLanterns }) {
  const spill = `url(#${glowId}-spill)`;
  return <g data-garden-light-pools="" className="garden-light-pools" data-light={period} aria-hidden="true">
    {bulbs.map(([x, y]) => <ellipse key={x} cx={x} cy={y + 14} rx="42" ry="34" fill={spill} opacity=".27"/>)}
    {lanterns.map(([x, y, grassX, grassY]) => <g key={x} data-lantern-pool="">
      <ellipse cx={grassX} cy={grassY} rx="155" ry="62" fill={spill} opacity=".7"/>
      <ellipse cx={x - 6} cy={y + 56} rx="99" ry="125" fill={spill} opacity=".52"/>
      <ellipse cx={x} cy={y} rx="50" ry="51" fill={`url(#${glowId})`}/>
      <ellipse cx={x} cy={y} rx="12" ry="20" fill={spill}/>
    </g>)}
    {stationNight && platformLanterns.map(([x, y]) => <g key={x} data-platform-pool="">
      <ellipse cx={x} cy={y + 9} rx="72" ry="26" fill={spill} opacity=".72"/>
      <ellipse cx={x} cy={y - 10} rx="42" ry="46" fill={spill} opacity=".54"/>
      <ellipse cx={x} cy={y} rx="2.5" ry="4" fill="#fff0a7"/>
    </g>)}
    {facadeLanterns.map(([x, y]) => <g key={x} data-station-facade-light="">
      <ellipse cx={x} cy={y - 10} rx="29" ry="48" fill={spill} opacity=".53"/>
      <ellipse cx={x} cy={y} rx="13" ry="16" fill={spill} opacity=".42"/>
    </g>)}
  </g>;
}

function Garland({ garden }) {
  if (!decorationVisible(garden, 'lights')) return null;
  return <g data-decoration="lights">
    {anchors.map(a => (!decorationVisible(garden, a.id) || plantArtwork(garden, a.id).level < 3) &&
      <g key={a.id} data-garland-support={a.id}>
        <path d={`M${a.x} ${a.ground}V${a.y - 10}`} stroke="#6e4b2d" strokeWidth="9" strokeLinecap="round"/>
        <path d={`M${a.x - 2} ${a.ground - 5}V${a.y - 10}`} stroke="#b48a51" strokeWidth="3"/>
        <ellipse cx={a.x} cy={a.ground + 2} rx="13" ry="3" fill="#38502b" opacity=".2"/>
      </g>)}
    {garlandSpans.map(([a, c, b]) =>
      <path key={a.id} d={`M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}`} fill="none" stroke="#58462c" strokeWidth="3"/>)}
    {garlandBulbs.map(([x, y]) => <g key={x} transform={`translate(${x} ${y - 16})`}>
          <path d="M0 0V8" stroke="#4c3b28" strokeWidth="2"/>
          <rect x="-3.5" y="7" width="7" height="5" rx="1" fill="#7c6133"/>
          <ellipse cy="16" rx="5" ry="7" fill="#e1c276"/>
        </g>)}
  </g>;
}

export default function IntegratedGarden({ garden, stageName }) {
  const glowId = `garden-glow-${useId().replace(/:/g, '')}`;
  const visible = id => decorationVisible(garden, id);
  const complete = isCompleteGarden(garden);
  const { period, afterDark } = useVillageLight();
  const stationNight = garden.station?.read && period === 'night';
  const completeStation = complete && garden.station?.read && stationHas(garden.station, 'railway');
  const facadeLanterns = stationNight && stationHas(garden.station, 'sign')
    ? (completeStation ? [[966, 393], [1033, 392]] : [[961, 388], [1026, 389]]) : [];
  const paintedGarden = completeStation || (complete && !garden.station?.read);
  const bulbs = visible('lights') ? (paintedGarden ? paintedBulbs : garlandBulbs) : [];
  const lanterns = visible('lanterns');
  const meadow = visible('river') ? 'meadow-river-quiet' : 'meadow-quiet';
  const landscape = visible('pond') ? `${meadow}-pond` : meadow;
  const names = DECORATIONS.filter(d => visible(d.id)).map(d => d.name);
  const item = (id, x, y, width, height, fit = 'xMidYMax meet') => visible(id) && <g data-decoration={id}><Artwork name={id} x={x} y={y} width={width} height={height} preserveAspectRatio={fit}/></g>;
  return <div className="garden-landscape garden-painted" data-station-night={stationNight || undefined}>
    <svg viewBox="0 0 1760 896" role="img" aria-label={`${stageName}. ${names.length ? names.join(', ') : 'Украшений пока нет'}`}>
      <defs>
        <radialGradient id={glowId}><stop stopColor="#ffd44b" stopOpacity=".5"/><stop offset="1" stopColor="#ffcb3c" stopOpacity="0"/></radialGradient>
        <radialGradient id={`${glowId}-spill`}>
          <stop stopColor="#ffd98b" stopOpacity=".62"/>
          <stop offset=".46" stopColor="#ffc463" stopOpacity=".32"/>
          <stop offset="1" stopColor="#ffa443" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <g className="garden-artwork" data-light={period}>
      {completeStation ? <RailwayScenery garden={garden} complete/> :
        complete && !garden.station?.read ? <Artwork name="complete" preserveAspectRatio="none"/> : <>
      <Artwork name={landscape} preserveAspectRatio="none"/>
      <RailwayScenery garden={garden}/>
      <Plant garden={garden} id="apple" x={-10} y={15} width={470} height={450}/>
      <Plant garden={garden} id="cherry" x={445} y={95} width={440} height={395}/>
      <Plant garden={garden} id="pear" x={1320} y={70} width={440} height={450}/>
      {item('birdhouse', 372, 265, 146, 235)}
      {item('fence', 650, 380, 180, 130)}
      {item('mushrooms', 530, 435, 90, 60)}
      {item('bench', 1510, 420, 180, 115)}
      {lanterns && <g data-decoration="lanterns">
        <Artwork name="lanterns" x={-30} y={255} width={210} height={320}/>
        <Artwork name="lanterns" x={1590} y={280} width={210} height={340}/>
      </g>}
      <Garland garden={garden}/>
      <Plant garden={garden} id="flowers" x={-5} y={535} width={385} height={205}/>
      {item('gnome', 392, 552, 115, 165)}
      <Plant garden={garden} id="tulips" x={455} y={610} width={285} height={190}/>
      {item('gnome-fisher', 1250, 413, 245, 165)}
      {item('bridge', 1115, 545, 580, 210, 'none')}
      {item('picnic', 15, 665, 440, 220)}
      {item('butterflies', 265, 490, 210, 70)}
      </>}
      </g>
      {afterDark && (lanterns || bulbs.length > 0) && <GardenLightPools glowId={glowId}
        period={period} lanterns={lanterns ? (paintedGarden ? paintedLanterns : gardenLanterns) : []}
        bulbs={bulbs} stationNight={stationNight && lanterns} facadeLanterns={lanterns ? facadeLanterns : []}/>}
      {afterDark && bulbs.length > 0 && <g data-garland-glow="" aria-hidden="true">
        {bulbs.map(([x, y]) => <g key={x}>
          <circle cx={x} cy={y} r={paintedGarden ? 24 : 20} fill={`url(#${glowId})`}/>
          {!paintedGarden && <ellipse cx={x} cy={y} rx="4" ry="6" fill="#fff2a1"/>}
        </g>)}
      </g>}
    </svg>
    <span className="garden-stage">{stageName}</span>
  </div>;
}
