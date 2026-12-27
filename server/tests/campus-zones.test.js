import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveZoneId } from '../src/config/campusZones.js';

describe('resolveZoneId whole-word location detection', () => {
  it('returns null for false-positive substrings and unknown locations', () => {
    assert.equal(resolveZoneId(null, 'Ground floor lobby, Block C'), null);
    assert.equal(resolveZoneId(null, 'Inside my backpack near gate 3'), null);
    assert.equal(resolveZoneId(null, 'Campus 12 parking'), null);
  });

  it('resolves hostel codes, apostrophe names, campus blocks, and library accurately', () => {
    assert.equal(resolveZoneId(null, 'QC-4 reception'), 'hostel_north');
    assert.equal(resolveZoneId(null, 'QC4'), 'hostel_north');
    assert.equal(resolveZoneId(null, "Queen's Castle 4"), 'hostel_north');
    assert.equal(resolveZoneId(null, 'KP-7'), 'hostel_north');
    assert.equal(resolveZoneId(null, 'Campus 25 lab'), 'academic_block_b');
    assert.equal(resolveZoneId(null, 'Central Library 2nd floor'), 'central_library');
  });

  it('supports apostrophes on King Palace and pluralized aliases', () => {
    assert.equal(resolveZoneId(null, "King's Palace"), 'hostel_north');
    assert.equal(resolveZoneId(null, 'Near the sports grounds'), 'sports_complex');
    assert.equal(resolveZoneId(null, 'Between hostels'), 'hostel_south');
  });
});
