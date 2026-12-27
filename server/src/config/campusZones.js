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
    aliases: ['north hostel', 'kp', 'queens castle', 'qc', 'king palace', 'kings palace'],
    x: 18,
    y: 18,
    isSafeHandoffSpot: false,
  },
  {
    id: 'hostel_south',
    name: 'South Hostels',
    aliases: ['south hostel', 'hostel'],
    x: 82,
    y: 80,
    isSafeHandoffSpot: false,
  },
  {
    id: 'sports_complex',
    name: 'Sports Complex & Grounds',
    aliases: ['sports', 'stadium', 'sports ground', 'gym', 'basketball court'],
    x: 76,
    y: 26,
    isSafeHandoffSpot: false,
  },
];

const ZONE_BY_ID = new Map(CAMPUS_ZONES.map((zone) => [zone.id, zone]));

export function getCampusZone(zoneId) {
  if (!zoneId) return null;
  return ZONE_BY_ID.get(String(zoneId).trim()) ?? null;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeLocationText(value) {
  return String(value)
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .trim();
}

function matchesLocationTerm(normalizedText, rawTerm) {
  const term = normalizeLocationText(rawTerm);
  if (!term) return false;
  const escaped = escapeRegex(term);
  const suffix = term === 'kp' || term === 'qc' ? '(?:[-\\s]?\\d+)?' : 's?';
  return new RegExp(`\\b${escaped}${suffix}\\b`, 'i').test(normalizedText);
}

export function resolveZoneId(zoneId, locationText) {
  if (zoneId && ZONE_BY_ID.has(String(zoneId).trim())) {
    return String(zoneId).trim();
  }
  if (!locationText) return null;
  const normalized = normalizeLocationText(locationText);
  if (!normalized) return null;
  for (const zone of CAMPUS_ZONES) {
    if (
      matchesLocationTerm(normalized, zone.id.replaceAll('_', ' ')) ||
      matchesLocationTerm(normalized, zone.name)
    ) {
      return zone.id;
    }
    if (zone.aliases.some((alias) => matchesLocationTerm(normalized, alias))) {
      return zone.id;
    }
  }
  return null;
}

export function getZoneDistanceScore(zoneIdA, zoneIdB) {
  const zoneA = getCampusZone(zoneIdA);
  const zoneB = getCampusZone(zoneIdB);
  if (!zoneA || !zoneB) {
    return 0;
  }
  if (zoneA.id === zoneB.id) {
    return 1.0;
  }
  const dx = zoneA.x - zoneB.x;
  const dy = zoneA.y - zoneB.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 30) {
    return 0.6;
  }
  if (distance <= 60) {
    return 0.2;
  }
  return 0;
}
