import type { MapMarkerColor } from '../stores/gameStore';
import type { Question } from '../types';

export interface MapInteractionState {
  entityMarkings: Record<string, MapMarkerColor>;
  autoEntityMarkings?: Record<string, MapMarkerColor>;
  showAutoMarkings?: boolean;
  onToggleAutoMarkings?: () => void;
  activeMarkerColor: MapMarkerColor;
  setActiveMarkerColor: (color: MapMarkerColor) => void;
  handleEntityMapClick: (name: string, isSecondary?: boolean) => void;
  clearMapMarkings: () => void;
  isGameOver: boolean;
  isMarkMode?: boolean;
}

export function normalizeAutoKey(name: string): string {
  return name
    .trim()
    .replace(/[łŁ]/g, 'L')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function computeAutoEntityMarkings(questions: readonly Question[]): Record<string, MapMarkerColor> {
  const ruledOut = new Set<string>();
  let positive: Set<string> | null = null;

  for (const question of questions) {
    const highlight = question.map_highlight;
    if (!highlight || !highlight.supported) continue;

    if (question.answer === true && positive === null) {
      // The first yes establishes the blue pool without coloring other countries.
      positive = new Set<string>();
      for (const name of highlight.matched || []) {
        const key = normalizeAutoKey(name);
        if (!ruledOut.has(key)) positive.add(key);
      }
    } else if (question.answer === false || question.answer === true) {
      // A later yes only rules out explicitly eliminated members of the blue pool.
      // On a no, mark every explicit elimination, even outside the blue pool.
      for (const name of highlight.eliminated || []) {
        const key = normalizeAutoKey(name);
        const wasPositive = positive?.delete(key);
        if (question.answer === false || wasPositive) ruledOut.add(key);
      }
    }
  }

  const markings: Record<string, MapMarkerColor> = {};
  for (const name of ruledOut) {
    markings[name] = 'orange';
  }
  if (positive) {
    for (const name of positive) {
      markings[name] = 'blue';
    }
  }
  return markings;
}

export function mapClickColor(activeColor: MapMarkerColor, isSecondary = false): MapMarkerColor {
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
    return 'red';
  }
  if (!isSecondary) return activeColor;
  switch (activeColor) {
    case 'green': return 'red';
    case 'red': return 'green';
    case 'blue': return 'orange';
    case 'orange': return 'blue';
    case 'yellow': return 'orange';
  }
}

export function toggleMapMarking(
  markings: Record<string, MapMarkerColor>,
  name: string,
  color: MapMarkerColor,
): Record<string, MapMarkerColor> {
  const normalized = name.toUpperCase();
  const nextMarkings = { ...markings };
  if (nextMarkings[normalized] === color) {
    delete nextMarkings[normalized];
  } else {
    nextMarkings[normalized] = color;
  }
  return nextMarkings;
}
