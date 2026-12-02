import React from 'react';
import { stationArtworkStage, stationHas } from './stationProgress.js';
import { decorationVisible } from './gardenProgress.js';
import station0 from './assets/station/station-abandoned.webp';
import station1 from './assets/station/station-roof.webp';
import station2 from './assets/station/station-walls.webp';
import station3 from './assets/station/station-sign.webp';
import bridge from './assets/station/railway-bridge.webp';
import dry from './assets/station/railway-dry.webp';
import approved from './assets/station/station-approved.webp';

export const stationImages = [station0, station1, station2, station3];

export default function RailwayScenery({ garden, complete = false }) {
  const station = garden.station;
  if (!station?.read) return null;
  const rails = stationHas(station, 'railway');
  return <g data-station-stage={stationArtworkStage(station)}>
    {complete ? <image href={approved} width="1760" height="896" preserveAspectRatio="none"/> : <>
      <image href={stationImages[stationArtworkStage(station)]} x="803" y="285" width="377" height="190"/>
      {rails && <image href={decorationVisible(garden, 'river') ? bridge : dry}
        x="222" y="-8" width="1461" height="896" preserveAspectRatio="none" data-railway="built"/>}
    </>}
    {stationHas(station, 'sign') && station.name && <text data-station-sign="" x={complete ? 1036 : 1025} y={complete ? 365 : 361}
      textAnchor="middle" fill="#442b1c" fontFamily="Georgia, serif" fontSize="9.5" fontWeight="700"
      textLength={station.name.length > 7 ? 44 : undefined} lengthAdjust="spacingAndGlyphs">{station.name}</text>}
  </g>;
}
