export const CAMPUS_ZONES = [
  {
    id: 'central_library',
    name: 'Central Library',
    aliases: ['library', 'central lib', 'reading hall'],
    x: 50,
    y: 50,
    isSafeHandoffSpot: true,
  },
  {
    id: 'student_center',
    name: 'Student Activity Center',
    aliases: ['sac', 'student center', 'activity center', 'ksac'],
    x: 42,
    y: 44,
    isSafeHandoffSpot: true,
  },
  {
    id: 'main_cafeteria',
    name: 'Main Food Court / Cafeteria',
    aliases: ['cafeteria', 'food court', 'canteen', 'cafe'],
    x: 58,
    y: 54,
    isSafeHandoffSpot: true,
  },
  {
    id: 'academic_block_a',
    name: 'Academic Block A',
    aliases: ['block a', 'campus 1', 'campus 15', 'auditorium'],
    x: 28,
    y: 35,
    isSafeHandoffSpot: false,
  },
  {
    id: 'academic_block_b',
    name: 'Academic Block B',
    aliases: ['block b', 'campus 25', 'lab block'],
    x: 34,
    y: 62,
    isSafeHandoffSpot: false,
  },
  {
    id: 'hostel_north',
    name: 'North Hostels',
    aliases: ['north hostel', 'kp', 'queens castle', 'king palace'],
    x: 18,
    y: 18,
    isSafeHandoffSpot: false,
  },
  {
    id: 'hostel_south',
    name: 'South Hostels',
    aliases: ['south hostel', 'qc', 'hostel'],
    x: 82,
    y: 80,
    isSafeHandoffSpot: false,
  },
  {
    id: 'sports_complex',
    name: 'Sports Complex & Grounds',
    aliases: ['sports', 'stadium', 'ground', 'gym', 'basketball court'],
    x: 76,
    y: 26,
    isSafeHandoffSpot: false,
  },
];

const ZONE_BY_ID = new Map(CAMPUS_ZONES.map((zone) => [zone.id, zone]));

export function getZoneLabel(zoneId) {
  if (!zoneId) return '';
  return ZONE_BY_ID.get(zoneId)?.name || zoneId;
}

export const SAFE_HANDOFF_ZONES = CAMPUS_ZONES.filter((zone) => zone.isSafeHandoffSpot);
