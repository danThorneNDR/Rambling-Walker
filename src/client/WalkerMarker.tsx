import { useState } from 'react';
import { createPortal } from 'react-dom';
import { divIcon } from 'leaflet';
import { Marker } from 'react-leaflet';
import './walker.css';

function Block({ part }: { part: string }) {
  return (
    <div className={`block-3d ${part}`}>
      <i /><i /><i /><i /><i /><i />
    </div>
  );
}

function Hiker({ angle, walking = false }: { angle: number; walking?: boolean }) {
  return (
    <div className={walking ? 'hiker walking' : 'hiker'} aria-hidden="true"
      style={{ transform: `perspective(260px) rotateX(-12deg) rotateY(${angle}deg)` }}>
      <Block part="head" />
      <Block part="hat" />
      <Block part="brim" />
      <Block part="jacket" />
      <Block part="scarf" />
      <Block part="pack" />
      <Block part="bedroll" />
      {['left', 'right'].map((side) => (
        <div className={`limb arm ${side}`} key={side}><Block part="sleeve" /><Block part="hand" /></div>
      ))}
      {['left', 'right'].map((side) => (
        <div className={`limb leg ${side}`} key={side}><Block part="trousers" /><Block part="boot" /></div>
      ))}
    </div>
  );
}

export function HikerPreview({ walking }: { walking: boolean }) {
  const [angle, setAngle] = useState(-32);
  return (
    <div className="hiker-preview" role="group" aria-label="3D hiker preview">
      <Hiker angle={angle} walking={walking} />
      <div className="hiker-controls">
        <button aria-label="Rotate hiker left" onClick={() => setAngle(angle - 45)}>↶</button>
        <span>3D hiker</span>
        <button aria-label="Rotate hiker right" onClick={() => setAngle(angle + 45)}>↷</button>
      </div>
    </div>
  );
}

export default function WalkerMarker({ position, walking, heading }: {
  position: [number, number];
  walking: boolean;
  heading: number | null;
}) {
  // Leaflet moves the outer element; the portal keeps the gait running across GPS fixes.
  const [{ host, icon }] = useState(() => {
    const host = document.createElement('div');
    const icon = divIcon({ html: host, className: 'walker-pin', iconSize: [50, 64], iconAnchor: [25, 60] });
    return { host, icon };
  });

  return (
    <>
      <Marker position={position} icon={icon} interactive={false} keyboard={false} />
      {createPortal(
        <div role="img" aria-label="Your last GPS position">
          <Hiker angle={heading === null ? 35 : 180 - heading} walking={walking} />
        </div>,
        host,
      )}
    </>
  );
}
