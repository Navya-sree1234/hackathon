export const VENUES = {
  campus: {
    id: 'campus',
    label: 'University Campus',
    recoveryDesk: 'Student Union Lost & Found Desk (Room 104)',
    recoveryHours: 'Mon–Sat 8:00 AM – 8:00 PM',
    locations: [
      { name: 'Main Library 2F', zone: 'Academic Core', x: 120, y: 180, neighbors: ['Main Quad', 'Science & Engineering Hall'] },
      { name: 'Science & Engineering Hall', zone: 'Academic Core', x: 220, y: 150, neighbors: ['Main Library 2F', 'Lecture Hall B'] },
      { name: 'Lecture Hall B', zone: 'Academic Core', x: 270, y: 210, neighbors: ['Science & Engineering Hall', 'Main Quad'] },
      { name: 'Main Quad', zone: 'Central Grounds', x: 180, y: 270, neighbors: ['Main Library 2F', 'Lecture Hall B', 'Student Union Cafeteria'] },
      { name: 'Student Union Cafeteria', zone: 'Student Life', x: 140, y: 360, neighbors: ['Main Quad', 'Campus Security Desk'] },
      { name: 'Sports Complex', zone: 'Athletics', x: 380, y: 390, neighbors: ['Student Union Cafeteria'] },
      { name: 'Campus Security Desk', zone: 'Administration', x: 90, y: 410, neighbors: ['Student Union Cafeteria'] },
    ],
  },
  public_space: {
    id: 'public_space',
    label: 'Public Transit & Airport Hub',
    recoveryDesk: 'Central Concourse Lost Property Office (Counter B)',
    recoveryHours: 'Daily 6:00 AM – 11:00 PM',
    locations: [
      { name: 'Terminal A Gate 12', zone: 'Airside Concourse', x: 90, y: 120, neighbors: ['Security Checkpoint North', 'Central Concourse'] },
      { name: 'Security Checkpoint North', zone: 'Screening', x: 170, y: 170, neighbors: ['Terminal A Gate 12', 'Central Concourse'] },
      { name: 'Central Concourse', zone: 'Main Hall', x: 240, y: 240, neighbors: ['Terminal A Gate 12', 'Security Checkpoint North', 'Baggage Claim 3', 'Info & Lost Property Desk'] },
      { name: 'Baggage Claim 3', zone: 'Arrivals', x: 320, y: 310, neighbors: ['Central Concourse', 'Metro Platform 2'] },
      { name: 'Metro Platform 2', zone: 'Rail Transit', x: 400, y: 380, neighbors: ['Baggage Claim 3'] },
      { name: 'Info & Lost Property Desk', zone: 'Main Hall', x: 220, y: 290, neighbors: ['Central Concourse'] },
    ],
  },
  event: {
    id: 'event',
    label: 'Large Conference & Festival',
    recoveryDesk: 'Main Entrance Command & Info Booth',
    recoveryHours: 'Event Hours 7:30 AM – 11:30 PM',
    locations: [
      { name: 'Main Keynote Stage', zone: 'Auditorium', x: 150, y: 140, neighbors: ['Expo Hall Booths', 'VIP & Speaker Lounge'] },
      { name: 'Expo Hall Booths', zone: 'Exhibition', x: 240, y: 220, neighbors: ['Main Keynote Stage', 'Workshop Room C', 'Food Court Pavilion'] },
      { name: 'Workshop Room C', zone: 'Breakout Wing', x: 340, y: 190, neighbors: ['Expo Hall Booths'] },
      { name: 'VIP & Speaker Lounge', zone: 'Backstage', x: 110, y: 240, neighbors: ['Main Keynote Stage', 'Event Command & Info Booth'] },
      { name: 'Food Court Pavilion', zone: 'Plaza', x: 260, y: 330, neighbors: ['Expo Hall Booths', 'Event Command & Info Booth'] },
      { name: 'Event Command & Info Booth', zone: 'Entrance', x: 160, y: 380, neighbors: ['VIP & Speaker Lounge', 'Food Court Pavilion'] },
    ],
  },
};

export function findLocationMeta(venueType, locationName) {
  const venue = VENUES[venueType] || VENUES.campus;
  if (!locationName) {
    return { venue, location: venue.locations[0] };
  }
  const lower = locationName.toLowerCase();
  const exact = venue.locations.find((l) => l.name.toLowerCase() === lower);
  if (exact) return { venue, location: exact };

  const partial = venue.locations.find(
    (l) => lower.includes(l.name.toLowerCase()) || l.name.toLowerCase().includes(lower)
  );
  if (partial) return { venue, location: partial };

  // Fallback synthetic coordinate near center of venue
  return {
    venue,
    location: {
      name: locationName,
      zone: 'General Area',
      x: 200,
      y: 250,
      neighbors: [],
    },
  };
}

export function computeSpatialScore(itemA, itemB) {
  if (itemA.venueType !== itemB.venueType) {
    return { score: 0.15, distanceMeters: null, reason: 'Different venue contexts' };
  }
  const metaA = findLocationMeta(itemA.venueType, itemA.locationName);
  const metaB = findLocationMeta(itemB.venueType, itemB.locationName);
  const locA = metaA.location;
  const locB = metaB.location;

  if (locA.name.toLowerCase() === locB.name.toLowerCase()) {
    return { score: 1.0, distanceMeters: 0, reason: `Exact location match (${locA.name})` };
  }

  const dx = (itemA.coordinates?.x ?? locA.x) - (itemB.coordinates?.x ?? locB.x);
  const dy = (itemA.coordinates?.y ?? locA.y) - (itemB.coordinates?.y ?? locB.y);
  const distanceMeters = Math.round(Math.hypot(dx, dy));

  const isNeighbor =
    (locA.neighbors || []).includes(locB.name) || (locB.neighbors || []).includes(locA.name);
  const sameZone = locA.zone === locB.zone;

  let score = Math.max(0.1, Math.exp(-distanceMeters / 220));
  if (isNeighbor) score = Math.max(score, 0.82);
  else if (sameZone) score = Math.max(score, 0.72);

  // Security / Lost & Found Desk transfers are common
  if (
    locA.name.toLowerCase().includes('desk') ||
    locB.name.toLowerCase().includes('desk') ||
    locA.name.toLowerCase().includes('booth') ||
    locB.name.toLowerCase().includes('booth')
  ) {
    score = Math.max(score, 0.75);
  }

  return {
    score: Number(Math.min(1, score).toFixed(3)),
    distanceMeters,
    reason: isNeighbor
      ? `Adjacent zones (${locA.name} ↔ ${locB.name}, ~${distanceMeters}m)`
      : sameZone
      ? `Same zone (${locA.zone}, ~${distanceMeters}m apart)`
      : `~${distanceMeters}m apart within ${metaA.venue.label}`,
  };
}
