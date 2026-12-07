import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import type { Sighting } from '../types';
import { makeProjection } from './projection';
import { MarkerLayer } from './MarkerLayer';

const now = Date.parse('2026-11-24T12:00:00Z');

function mk(id: string, ageHours: number, lat: number, lng: number): Sighting {
  return {
    id,
    epochMs: now - ageHours * 3_600_000,
    species: 'orca',
    ecotype: null,
    pods: [],
    individuals: [],
    lat,
    lng,
    count: null,
    trusted: 1,
    comment: '',
    sourceEntity: 'test',
    region: null,
    mergedIds: [],
    reportCount: 1,
  };
}

describe('MarkerLayer', () => {
  const width = 1400;
  const height = 800;
  const frame = {
    projection: makeProjection(width, height),
    width,
    height,
    transform: { k: 1, x: 0, y: 0 },
  };
  // Far apart, so neither declutter nor clustering folds them together.
  const fresh = mk('FRESH', 1, 48.52, -123.17);
  const old = mk('OLD', 48, 47.6, -122.45);

  const renderLayer = (selectedId: string | null) =>
    render(
      <svg>
        <MarkerLayer
          sightings={[fresh, old]}
          frame={frame}
          nowMs={now}
          windowHours={72}
          selectedId={selectedId}
          newIds={[]}
          onSelect={() => {}}
        />
      </svg>,
    ).container;

  const labels = (c: HTMLElement) =>
    [...c.querySelectorAll('.marker')].map((m) => ({
      dot: m.querySelector('.marker__dot') !== null,
      selected: m.getAttribute('aria-pressed') === 'true',
    }));

  it('paints oldest first, steps old sightings back to a dot', () => {
    // Input is newest-first; the newest must paint last (on top).
    expect(labels(renderLayer(null))).toEqual([
      { dot: true, selected: false },
      { dot: false, selected: false },
    ]);
  });

  it('raises the selected marker to the top and restores its plate', () => {
    expect(labels(renderLayer('OLD'))).toEqual([
      { dot: false, selected: false },
      { dot: false, selected: true },
    ]);
  });
});
