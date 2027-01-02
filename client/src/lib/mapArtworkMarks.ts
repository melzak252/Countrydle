import { MAP_THEME } from './mapTheme';

const markers = MAP_THEME.countries.markers;
const green = MAP_THEME.countries.correct.fillColor;

// The same cream, sea and marker colours as the in-game map and the two main game logos.
export const MAP_ART = { sea: '#c5dff3', land: '#f4efd8', border: '#8a8468' } as const;

export type MapShape = { d: string; area: number; largest: number; x: number; y: number };
export type MapRecipe = 'question' | 'quiz' | 'border' | 'challenge' | 'duel-blue' | 'duel-red';

// Each spot is [horizontal, vertical, colour], relative to the extent of the drawn shapes.
const recipes: Record<MapRecipe, readonly (readonly [number, number, string])[]> = {
  // One hidden target among answered clues.
  question: [
    [0.52, 0.42, green],
    [0.3, 0.58, markers.blue.fillColor],
    [0.68, 0.62, markers.blue.fillColor],
    [0.22, 0.3, markers.red.fillColor],
    [0.5, 0.8, markers.red.fillColor],
    [0.8, 0.3, markers.yellow.fillColor],
  ],
  // The one place you have to find.
  quiz: [[0.5, 0.5, markers.yellow.fillColor]],
  // A route from start to finish.
  border: [
    [0.18, 0.7, green],
    [0.4, 0.57, markers.yellow.fillColor],
    [0.62, 0.43, markers.yellow.fillColor],
    [0.84, 0.3, markers.red.fillColor],
  ],
  // Mostly banned.
  challenge: [
    [0.52, 0.42, green],
    [0.22, 0.3, markers.red.fillColor],
    [0.3, 0.68, markers.red.fillColor],
    [0.72, 0.65, markers.red.fillColor],
    [0.8, 0.28, markers.red.fillColor],
  ],
  'duel-blue': [[0.53, 0.35, markers.blue.fillColor], [0.22, 0.35, markers.blue.fillColor]],
  'duel-red': [[0.53, 0.35, markers.red.fillColor], [0.22, 0.35, markers.red.fillColor]],
};

// Smallest patch, in viewBox units, that still reads on a card-sized icon; larger on crowded maps.
const MIN_PATCH_AREA = 160;
const MIN_DENSE_PATCH_AREA = 420;

/** Colours a few shapes, merging neighbours where a single shape would be too small to see. */
export function createMarks(shapes: readonly MapShape[], recipe: MapRecipe): { color: string; d: string }[] {
  if (!shapes.length) return [];
  const xs = shapes.map((shape) => shape.x);
  const ys = shapes.map((shape) => shape.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const free = new Set(shapes);
  const minArea = shapes.length > 100 ? MIN_DENSE_PATCH_AREA : MIN_PATCH_AREA;
  const marks = new Map<string, string>();
  const takeNearest = (x: number, y: number) => {
    let nearest: MapShape | undefined;
    let best = Infinity;
    for (const shape of free) {
      const distance = (shape.x - x) ** 2 + (shape.y - y) ** 2;
      if (distance < best) {
        best = distance;
        nearest = shape;
      }
    }
    if (nearest) free.delete(nearest);
    return nearest;
  };
  for (const [fractionX, fractionY, color] of recipes[recipe]) {
    const seed = takeNearest(left + width * fractionX, top + height * fractionY);
    let next = seed;
    let area = 0;
    while (seed && next) {
      marks.set(color, (marks.get(color) ?? '') + next.d);
      area += next.area;
      next = area < minArea ? takeNearest(seed.x, seed.y) : undefined;
    }
  }
  return [...marks].map(([color, d]) => ({ color, d }));
}
