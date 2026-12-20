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

export default function WalkerMarker({ position, walking }: {
  position: [number, number];
  walking: boolean;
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
        <div className={walking ? 'hiker walking' : 'hiker'} role="img" aria-label="Your last GPS position">
          <Block part="head" />
          <Block part="hat" />
          <Block part="jacket" />
          <Block part="pack" />
          <div className="limb arm left"><Block part="sleeve" /><Block part="hand" /></div>
          <div className="limb arm right"><Block part="sleeve" /><Block part="hand" /></div>
          <div className="limb leg left"><Block part="trousers" /><Block part="boot" /></div>
          <div className="limb leg right"><Block part="trousers" /><Block part="boot" /></div>
        </div>,
        host,
      )}
    </>
  );
}
