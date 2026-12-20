export type Facility = 'Parking' | 'Toilets' | 'Refreshments' | 'Public transport';

export type LocalGuide = {
  sights: { name: string; description: string }[];
  facilities: { type: Facility; location: string }[];
  source?: string;
};

const stackpoleFacilities = 'https://www.nationaltrust.org.uk/visit/wales/stackpole-estate/family-days-out-at-stackpole';

export const localGuides: Partial<Record<string, LocalGuide>> = {
  'pen-y-fan': {
    sights: [
      { name: 'Pen y Fan summit', description: 'On a clear day you can see across the Severn Estuary from this 886-metre peak.' },
      { name: 'Llyn Cwm Llwch', description: 'Look north-west from Corn Du for the lake tucked below the steep slopes.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Pont ar Daf near Storey Arms (limited spaces)' },
      { type: 'Public transport', location: 'Buses serving Pont ar Daf' },
    ],
    source: 'https://www.nationaltrust.org.uk/visit/wales/bannau-brycheiniog-brecon-beacons/exploring-pen-y-fan-and-corn-du',
  },
  'cwm-penamnen-short': {
    sights: [
      { name: 'Sarn Helen', description: 'The return path follows part of a Roman road through the valley.' },
      { name: 'Penamnen Houses', description: 'Watch for the ruins of this 15th-century residence on the way back to Dolwyddelan.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Dolwyddelan station car park' },
      { type: 'Public transport', location: 'Dolwyddelan railway station at the start of the loop' },
    ],
  },
  'constitution-hill': {
    sights: [
      { name: 'Aberystwyth Cliff Railway', description: 'The funicular climbs from the north end of the promenade to views across Cardigan Bay.' },
      { name: 'Camera obscura', description: 'When open, the hilltop camera projects a moving picture of the surrounding coast.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Aberystwyth town' },
      { type: 'Toilets', location: 'Public toilets in Aberystwyth' },
      { type: 'Refreshments', location: 'Cliff railway café on Constitution Hill' },
    ],
    source: 'https://aberystwythcliffrailway.co.uk/',
  },
  'bosherston-lily-ponds': {
    sights: [
      { name: 'Bosherston Causeway', description: 'The crossing takes you out over the western arm of the lake.' },
      { name: 'Fishpond Camp', description: 'A side path on the limestone bluff leads to an ancient fort that once overlooked a tidal inlet.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Lily Ponds car park in Bosherston village' },
      { type: 'Toilets', location: 'Toilet block at the Lily Ponds car park' },
    ],
    source: stackpoleFacilities,
  },
  'cwm-idwal': {
    sights: [
      { name: 'Llyn Idwal', description: 'Cliffs frame the lake in this glacier-carved valley that Charles Darwin studied in the 19th century.' },
      { name: 'Twll Du', description: 'Look for the cleft known as Devil’s Kitchen above the lake. The path towards it is steep and rocky.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Ogwen Centre (very limited spaces)' },
      { type: 'Public transport', location: 'Llyn Ogwen bus stop, a minute’s walk from the start' },
      { type: 'Toilets', location: 'Ogwen Centre' },
      { type: 'Refreshments', location: 'Snack bar at the Ogwen Centre' },
    ],
    source: 'https://eryri.gov.wales/visit/ogwen/',
  },
  'stackpole-wildlife': {
    sights: [
      { name: 'Stackpole Head', description: 'In spring and summer, scan the limestone ledges for nesting guillemots.' },
      { name: 'Eight Arch Bridge', description: 'Pause here to watch the water for otters moving through the lakes.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Stackpole Quay car park' },
      { type: 'Toilets', location: 'Stackpole Quay car park' },
      { type: 'Refreshments', location: 'Boathouse tea-room at Stackpole Quay' },
    ],
    source: stackpoleFacilities,
  },
  'llanberis-path': {
    sights: [
      { name: 'Snowdon Mountain Railway', description: 'The path follows the railway, where engines use a toothed rack to push carriages uphill.' },
      { name: 'Cwm Hetiau', description: 'Near Clogwyn station, the “Valley of the Hats” recalls Victorian passengers losing their hats to the wind.' },
    ],
    facilities: [
      { type: 'Parking', location: 'Designated car parks in Llanberis village' },
      { type: 'Public transport', location: 'Sherpa’r Wyddfa buses to the Llanberis trailhead' },
    ],
  },
};
