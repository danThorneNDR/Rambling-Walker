import { useState } from 'react';
import { createPortal } from 'react-dom';
import { divIcon } from 'leaflet';
import { Marker } from 'react-leaflet';
import { colourKeys, colours, defaultAvatar, genders, type Avatar } from './avatar';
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

export function HikerPreview({ walking, editing, onToggle }: {
  walking: boolean;
  editing: boolean;
  onToggle: () => void;
}) {
  const [angle, setAngle] = useState(-32);
  return (
    <div className="hiker-preview" role="group" aria-label="3D hiker preview">
      <Hiker angle={angle} walking={walking} />
      <div className="hiker-controls">
        <button aria-label="Rotate hiker left" onClick={() => setAngle(angle - 45)}>↶</button>
        <button className="edit-hiker" aria-expanded={editing} onClick={onToggle}>
          {editing ? 'Done' : 'Customise'}
        </button>
        <button aria-label="Rotate hiker right" onClick={() => setAngle(angle + 45)}>↷</button>
      </div>
    </div>
  );
}

export function AvatarEditor({ avatar, onChange }: { avatar: Avatar; onChange: (next: Avatar) => void }) {
  return (
    <section className="avatar-editor" aria-label="Customise your hiker">
      <fieldset>
        <legend>Avatar gender</legend>
        {genders.map(gender => (
          <button key={gender} aria-pressed={avatar.gender === gender}
            onClick={() => onChange({ ...avatar, gender })}>{gender}</button>
        ))}
      </fieldset>
      <div className="avatar-colours">
        {colourKeys.map(key => (
          <label key={key}>
            <input type="color" value={avatar[key]}
              onChange={event => onChange({ ...avatar, [key]: event.target.value })} />
            {colours[key]}
          </label>
        ))}
      </div>
      <button className="button button-outline" onClick={() => onChange(defaultAvatar)}>Reset hiker</button>
    </section>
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
