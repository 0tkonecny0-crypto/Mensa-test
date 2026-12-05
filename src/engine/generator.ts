import type {
  ActiveRuleSpec,
  CellState,
  Difficulty,
  FillStyle,
  InnerShapeSize,
  LayerId,
  OptionCount,
  OuterShape,
  Puzzle,
  RuleType,
} from '../types/matrix';

interface RuleLayerResult {
  layer: LayerId;
  ruleType: RuleType;
  /** 9 values for cells 0..8 */
  values: unknown[];
  /** Valid candidate values for distractor generation */
  domain: unknown[];
  explanationCs: string;
  explanationEn: string;
  apply: (cell: CellState, val: unknown) => CellState;
}

const SHAPE_NAMES_CS: Record<OuterShape, string> = {
  circle: 'kruh',
  square: 'čtverec',
  triangle: 'trojúhelník',
  diamond: 'kosočtverec',
  pentagon: 'pětiúhelník',
  hexagon: 'šestiúhelník',
};

const SHAPE_NAMES_EN: Record<OuterShape, string> = {
  circle: 'circle',
  square: 'square',
  triangle: 'triangle',
  diamond: 'diamond',
  pentagon: 'pentagon',
  hexagon: 'hexagon',
};

const FILL_NAMES_CS: Record<FillStyle, string> = {
  hollow: 'prázdný (bílý)',
  striped: 'šrafovaný',
  solid: 'plný (černý)',
};

const FILL_NAMES_EN: Record<FillStyle, string> = {
  hollow: 'hollow (white)',
  striped: 'striped',
  solid: 'solid (black)',
};

const SIZE_NAMES_CS: Record<InnerShapeSize, string> = {
  sm: 'malý',
  md: 'střední',
  lg: 'velký',
};

const SIZE_NAMES_EN: Record<InnerShapeSize, string> = {
  sm: 'small',
  md: 'medium',
  lg: 'large',
};

const DIR_NAMES_CS = ['nahoru', 'vpravo nahoru', 'vpravo', 'vpravo dolů', 'dolů', 'vlevo dolů', 'vlevo', 'vlevo nahoru'];
const DIR_NAMES_EN = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: readonly T[]): T {
  return arr[randInt(0, arr.length - 1)];
}

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Transpose a 3x3 array so row-wise rules become column-wise rules */
function transpose3x3<T>(arr: T[]): T[] {
  const out = new Array<T>(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[c * 3 + r] = arr[r * 3 + c];
    }
  }
  return out;
}

/** Deterministic canonical serialization for uniqueness & deduplication checks */
export function serializeCell(c: CellState): string {
  return [
    c.outerShape ?? '-',
    c.outerShape ? (c.fillStyle ?? 'hollow') : '-',
    c.innerShape ?? '-',
    c.innerShape ? (c.innerShapeSize ?? 'md') : '-',
    c.cornerDots ?? 0,
    c.innerSpokes ?? 0,
    c.innerArrow ?? -1,
    c.innerDots ?? 0,
  ].join('|');
}

function makeLatinSquare<T>(items: [T, T, T]): T[] {
  const perm = shuffle(items);
  const shift = pick([1, 2]);
  const rows = [
    [perm[0], perm[1], perm[2]],
    [perm[shift % 3], perm[(1 + shift) % 3], perm[(2 + shift) % 3]],
    [perm[(2 * shift) % 3], perm[(1 + 2 * shift) % 3], perm[(2 + 2 * shift) % 3]],
  ];
  return shuffle(rows).flat();
}

// --- Rule Generators ---

function genOuterShapeDistribution(): RuleLayerResult {
  const triples: [OuterShape, OuterShape, OuterShape][] = [
    ['circle', 'square', 'triangle'],
    ['circle', 'diamond', 'hexagon'],
    ['square', 'triangle', 'pentagon'],
  ];
  const chosen = pick(triples);
  const values = makeLatinSquare(chosen);
  const target = values[8];
  const namesCs = chosen.map((s) => SHAPE_NAMES_CS[s]).join(', ');
  const namesEn = chosen.map((s) => SHAPE_NAMES_EN[s]).join(', ');

  return {
    layer: 'outerShape',
    ruleType: 'distribution',
    values,
    domain: chosen,
    explanationCs: `Vnější tvar (Distribuce 3): V každém řádku i sloupci jsou tvary ${namesCs}. V posledním řádku i sloupci chybí ${SHAPE_NAMES_CS[target]}.`,
    explanationEn: `Outer shape (Distribution of 3): Each row and column contains ${namesEn}. The missing shape in the last row/column is ${SHAPE_NAMES_EN[target]}.`,
    apply: (cell, val) => ({ ...cell, outerShape: val as OuterShape }),
  };
}

function genOuterShapeProgression(): RuleLayerResult {
  const seq: OuterShape[] = ['triangle', 'square', 'pentagon', 'hexagon'];
  const dir = pick([1, -1]);
  const axis = pick(['row', 'col'] as const);
  const secondaryStep = pick([0, dir]);
  let start = 0;
  if (dir === 1) {
    start = secondaryStep === 1 ? 0 : pick([0, 1]);
  } else {
    start = secondaryStep === -1 ? 3 : pick([2, 3]);
  }
  let values: OuterShape[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const idx = start + r * secondaryStep + c * dir;
      values.push(seq[Math.max(0, Math.min(3, idx))]);
    }
  }
  if (axis === 'col') {
    values = transpose3x3(values);
  }
  const target = values[8];
  const axisCs = axis === 'row' ? 'Po řádku zleva doprava' : 'Ve sloupci shora dolů';
  const axisEn = axis === 'row' ? 'Moving across each row' : 'Moving down each column';
  const stepTextCs = dir === 1 ? 'přibývá 1 vrchol (strana)' : 'ubývá 1 vrchol (strana)';
  const stepTextEn = dir === 1 ? 'adds 1 side' : 'removes 1 side';

  return {
    layer: 'outerShape',
    ruleType: 'progression',
    values,
    domain: seq,
    explanationCs: `Vnější tvar (Progrese): ${axisCs} vždy ${stepTextCs}. Výsledný tvar je ${SHAPE_NAMES_CS[target]}.`,
    explanationEn: `Outer shape (Progression): ${axisEn} ${stepTextEn}. The resulting shape is ${SHAPE_NAMES_EN[target]}.`,
    apply: (cell, val) => ({ ...cell, outerShape: val as OuterShape }),
  };
}

function genFillStyleDistribution(): RuleLayerResult {
  const fills: [FillStyle, FillStyle, FillStyle] = ['hollow', 'striped', 'solid'];
  const values = makeLatinSquare(fills);
  const target = values[8];

  return {
    layer: 'fillStyle',
    ruleType: 'distribution',
    values,
    domain: fills,
    explanationCs: `Výplň tvaru (Distribuce 3): V každém řádku i sloupci se střídají výplně prázdná, šrafovaná a plná. Chybí ${FILL_NAMES_CS[target]} výplň.`,
    explanationEn: `Fill style (Distribution of 3): Each row and column contains hollow, striped, and solid fills. The missing fill is ${FILL_NAMES_EN[target]}.`,
    apply: (cell, val) => ({ ...cell, fillStyle: val as FillStyle }),
  };
}

function genInnerShapeDistribution(): RuleLayerResult {
  const triples: [OuterShape, OuterShape, OuterShape][] = [
    ['circle', 'square', 'triangle'],
    ['circle', 'diamond', 'hexagon'],
  ];
  const chosen = pick(triples);
  const values = makeLatinSquare(chosen);
  const target = values[8];
  const namesCs = chosen.map((s) => SHAPE_NAMES_CS[s]).join(', ');
  const namesEn = chosen.map((s) => SHAPE_NAMES_EN[s]).join(', ');

  return {
    layer: 'innerShape',
    ruleType: 'distribution',
    values,
    domain: chosen,
    explanationCs: `Vnitřní tvar (Distribuce 3): Uprostřed se v každém řádku i sloupci střídají tvary ${namesCs}. Chybí ${SHAPE_NAMES_CS[target]}.`,
    explanationEn: `Inner shape (Distribution of 3): The center shape cycles through ${namesEn} in every row and column. Missing: ${SHAPE_NAMES_EN[target]}.`,
    apply: (cell, val) => ({ ...cell, innerShape: val as OuterShape }),
  };
}

function genInnerShapeSizeProgression(): RuleLayerResult {
  const sizes: InnerShapeSize[] = ['sm', 'md', 'lg'];
  const dir = pick([1, -1]);
  const axis = pick(['row', 'col'] as const);
  const rowOrder = dir === 1 ? sizes : ([...sizes].reverse() as InnerShapeSize[]);
  let values = [...rowOrder, ...rowOrder, ...rowOrder];
  if (axis === 'col') {
    values = transpose3x3(values);
  }
  const target = values[8];
  const axisCs = axis === 'row' ? 'V každém řádku zleva doprava' : 'V každém sloupci shora dolů';
  const axisEn = axis === 'row' ? 'Across each row' : 'Down each column';
  const dirCs = dir === 1 ? 'se vnitřní tvar zvětšuje (malý → střední → velký)' : 'se vnitřní tvar zmenšuje (velký → střední → malý)';
  const dirEn = dir === 1 ? 'the inner shape grows (small → medium → large)' : 'the inner shape shrinks (large → medium → small)';

  return {
    layer: 'innerShapeSize',
    ruleType: 'progression',
    values,
    domain: sizes,
    explanationCs: `Velikost vnitřního tvaru (Progrese): ${axisCs} ${dirCs}. Výsledná velikost je ${SIZE_NAMES_CS[target]}.`,
    explanationEn: `Inner shape size (Progression): ${axisEn}, ${dirEn}. The missing size is ${SIZE_NAMES_EN[target]}.`,
    apply: (cell, val) => ({ ...cell, innerShapeSize: val as InnerShapeSize }),
  };
}

function genInnerDotsProgression(): RuleLayerResult {
  const dir = pick([1, -1]);
  const axis = pick(['row', 'col'] as const);
  const secondaryStep = pick([0, dir]);
  let start = 1;
  if (dir === 1) {
    start = secondaryStep === 1 ? 1 : pick([1, 2, 3]);
  } else {
    start = secondaryStep === -1 ? 5 : pick([3, 4, 5]);
  }
  let values: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      values.push(start + r * secondaryStep + c * dir);
    }
  }
  if (axis === 'col') {
    values = transpose3x3(values);
  }
  const target = values[8];
  const axisCs = axis === 'row' ? 'V každém řádku zleva doprava' : 'V každém sloupci shora dolů';
  const axisEn = axis === 'row' ? 'Across each row' : 'Down each column';
  const stepCs = dir === 1 ? 'přibývá 1 tečka (+1)' : 'ubývá 1 tečka (-1)';
  const stepEn = dir === 1 ? 'increases by 1 (+1)' : 'decreases by 1 (-1)';

  return {
    layer: 'innerDots',
    ruleType: 'progression',
    values,
    domain: [1, 2, 3, 4, 5],
    explanationCs: `Vnitřní tečky (Progrese): ${axisCs} ${stepCs}. Výsledný počet je ${target}.`,
    explanationEn: `Inner dots (Progression): ${axisEn}, the dot count ${stepEn}. The missing cell has ${target} dot(s).`,
    apply: (cell, val) => ({ ...cell, innerDots: val as number }),
  };
}

function genInnerDotsDistribution(): RuleLayerResult {
  const counts: [number, number, number] = pick([
    [1, 2, 3],
    [2, 3, 4],
  ]);
  const values = makeLatinSquare(counts);
  const target = values[8];

  return {
    layer: 'innerDots',
    ruleType: 'distribution',
    values,
    domain: counts,
    explanationCs: `Vnitřní tečky (Distribuce 3): V každém řádku i sloupci jsou počty ${counts.join(', ')}. Chybějící počet je ${target}.`,
    explanationEn: `Inner dots (Distribution of 3): Each row and column has counts ${counts.join(', ')}. The missing count is ${target}.`,
    apply: (cell, val) => ({ ...cell, innerDots: val as number }),
  };
}

function genInnerArrowRotation(): RuleLayerResult {
  const step = pick([1, 2, -1, -2]); // 45° or 90° CW/CCW
  const axis = pick(['row', 'col'] as const);
  const secondaryStep = pick([0, 1, 2, -1]);
  const start = randInt(0, 7);
  let values: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      values.push(((start + r * secondaryStep + c * step) % 8 + 8) % 8);
    }
  }
  if (axis === 'col') {
    values = transpose3x3(values);
  }
  const target = values[8];
  const deg = Math.abs(step) * 45;
  const axisCs = axis === 'row' ? 'V každém řádku' : 'V každém sloupci';
  const axisEn = axis === 'row' ? 'Across each row' : 'Down each column';
  const dirCs = step > 0 ? 'po směru hodinových ručiček' : 'proti směru hodinových ručiček';
  const dirEn = step > 0 ? 'clockwise' : 'counter-clockwise';

  return {
    layer: 'innerArrow',
    ruleType: 'rotation',
    values,
    domain: [0, 1, 2, 3, 4, 5, 6, 7],
    explanationCs: `Středová šipka (Rotace): ${axisCs} se šipka otáčí o ${deg}° ${dirCs}. Výsledný směr je ${DIR_NAMES_CS[target]}.`,
    explanationEn: `Center arrow (Rotation): ${axisEn}, the arrow rotates ${deg}° ${dirEn}. The final direction is ${DIR_NAMES_EN[target]}.`,
    apply: (cell, val) => ({ ...cell, innerArrow: val as number }),
  };
}

function genCornerDotsRotation(): RuleLayerResult {
  const step = pick([1, -1]); // 90° CW or CCW
  const axis = pick(['row', 'col'] as const);
  const secondaryStep = pick([0, 1, -1]);
  const twoDots = Math.random() < 0.35;
  const start = randInt(0, 3);
  let values: number[] = [];
  const domain: number[] = [];

  for (let i = 0; i < 4; i++) {
    domain.push(twoDots ? (1 << i) | (1 << ((i + 1) % 4)) : 1 << i);
  }

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const pos = ((start + r * secondaryStep + c * step) % 4 + 4) % 4;
      const mask = twoDots ? (1 << pos) | (1 << ((pos + 1) % 4)) : 1 << pos;
      values.push(mask);
    }
  }
  if (axis === 'col') {
    values = transpose3x3(values);
  }
  const axisCs = axis === 'row' ? 'V každém řádku' : 'V každém sloupci';
  const axisEn = axis === 'row' ? 'Across each row' : 'Down each column';
  const dirCs = step > 0 ? 'o 90° po směru hodinových ručiček' : 'o 90° proti směru hodinových ručiček';
  const dirEn = step > 0 ? '90° clockwise' : '90° counter-clockwise';

  return {
    layer: 'cornerDots',
    ruleType: 'rotation',
    values,
    domain,
    explanationCs: `Rohové tečky (Rotace): ${axisCs} se pozice teček posouvá ${dirCs}.`,
    explanationEn: `Corner dots (Rotation): ${axisEn}, the corner dot position shifts ${dirEn}.`,
    apply: (cell, val) => ({ ...cell, cornerDots: val as number }),
  };
}

function generateBitmaskRows(
  bits: number[],
  mode: 'overlay' | 'xor'
): { values: number[]; domain: number[] } {
  const fullPool: number[] = [];
  const n = bits.length;
  for (let m = 1; m < 1 << n; m++) {
    let mask = 0;
    for (let i = 0; i < n; i++) {
      if (m & (1 << i)) mask |= 1 << bits[i];
    }
    fullPool.push(mask);
  }

  for (let attempt = 0; attempt < 200; attempt++) {
    const values: number[] = [];
    let hasOverlapInFirstTwoRows = false;
    let nonTrivial = true;

    for (let r = 0; r < 3; r++) {
      const c0 = pick(fullPool);
      const c1 = pick(fullPool);
      const c2 = mode === 'overlay' ? c0 | c1 : c0 ^ c1;
      if (c2 === 0) {
        nonTrivial = false;
        break;
      }
      if (r < 2 && (c0 & c1) !== 0) {
        hasOverlapInFirstTwoRows = true;
      }
      values.push(c0, c1, c2);
    }

    if (nonTrivial && hasOverlapInFirstTwoRows && values[2] !== values[0] && values[5] !== values[3]) {
      return { values, domain: fullPool };
    }
  }

  const b0 = 1 << bits[0];
  const b1 = 1 << bits[1];
  const b2 = 1 << bits[2];
  const b3 = 1 << bits[3];
  const r0 = [b0 | b1, b1 | b2, mode === 'overlay' ? b0 | b1 | b2 : b0 | b2];
  const r1 = [b2 | b3, b0 | b3, mode === 'overlay' ? b0 | b2 | b3 : b0 | b2];
  const r2 = [b0 | b3, b1 | b3, mode === 'overlay' ? b0 | b1 | b3 : b0 | b1];
  return { values: [...r0, ...r1, ...r2], domain: fullPool };
}

function genInnerSpokesBitmask(mode: 'overlay' | 'xor'): RuleLayerResult {
  const useCardinal = Math.random() < 0.6;
  const bits = useCardinal ? [0, 2, 4, 6] : [1, 3, 5, 7];
  const axis = pick(['row', 'col'] as const);
  const generated = generateBitmaskRows(bits, mode);
  const values = axis === 'col' ? transpose3x3(generated.values) : generated.values;

  const explanationCs =
    mode === 'overlay'
      ? axis === 'row'
        ? 'Středové paprsky (Překrytí / Sčítání): Paprsky z 1. a 2. sloupce se ve 3. sloupci spojí dohromady (překryté zůstávají).'
        : 'Středové paprsky (Překrytí / Sčítání): Paprsky z 1. a 2. řádku se ve 3. řádku spojí dohromady (překryté zůstávají).'
      : axis === 'row'
        ? 'Středové paprsky (XOR / Vyrušení): Paprsky, které se v 1. a 2. sloupci překrývají, zmizí; zůstanou jen nepřekryté.'
        : 'Středové paprsky (XOR / Vyrušení): Paprsky, které se v 1. a 2. řádku překrývají, zmizí; zůstanou jen nepřekryté.';

  const explanationEn =
    mode === 'overlay'
      ? axis === 'row'
        ? 'Center spokes (Overlay Addition): Spokes from column 1 and column 2 combine in column 3 (overlapping spokes remain).'
        : 'Center spokes (Overlay Addition): Spokes from row 1 and row 2 combine in row 3 (overlapping spokes remain).'
      : axis === 'row'
        ? 'Center spokes (XOR Cancellation): Overlapping spokes in columns 1 and 2 cancel out; only non-overlapping spokes remain.'
        : 'Center spokes (XOR Cancellation): Overlapping spokes in rows 1 and 2 cancel out; only non-overlapping spokes remain.';

  return {
    layer: 'innerSpokes',
    ruleType: mode,
    values,
    domain: generated.domain,
    explanationCs,
    explanationEn,
    apply: (cell, val) => ({ ...cell, innerSpokes: val as number }),
  };
}

function genCornerDotsBitmask(mode: 'overlay' | 'xor'): RuleLayerResult {
  const axis = pick(['row', 'col'] as const);
  const generated = generateBitmaskRows([0, 1, 2, 3], mode);
  const values = axis === 'col' ? transpose3x3(generated.values) : generated.values;

  const explanationCs =
    mode === 'overlay'
      ? axis === 'row'
        ? 'Rohové tečky (Překrytí / Sčítání): Rohové tečky z 1. a 2. sloupce se ve 3. sloupci sloučí dohromady.'
        : 'Rohové tečky (Překrytí / Sčítání): Rohové tečky z 1. a 2. řádku se ve 3. řádku sloučí dohromady.'
      : axis === 'row'
        ? 'Rohové tečky (XOR / Vyrušení): Shodné rohové tečky v 1. a 2. sloupci se vyruší a zmizí.'
        : 'Rohové tečky (XOR / Vyrušení): Shodné rohové tečky v 1. a 2. řádku se vyruší a zmizí.';

  const explanationEn =
    mode === 'overlay'
      ? axis === 'row'
        ? 'Corner dots (Overlay Addition): Corner dots from columns 1 and 2 combine in column 3.'
        : 'Corner dots (Overlay Addition): Corner dots from rows 1 and 2 combine in row 3.'
      : axis === 'row'
        ? 'Corner dots (XOR Cancellation): Identical corner dots in columns 1 and 2 cancel out.'
        : 'Corner dots (XOR Cancellation): Identical corner dots in rows 1 and 2 cancel out.';

  return {
    layer: 'cornerDots',
    ruleType: mode,
    values,
    domain: generated.domain,
    explanationCs,
    explanationEn,
    apply: (cell, val) => ({ ...cell, cornerDots: val as number }),
  };
}

// --- Rule Combination Planner ---

interface TaggedFactory {
  ruleType: RuleType;
  fn: () => RuleLayerResult;
}

const OUTER_SHAPE_RULES: TaggedFactory[] = [
  { ruleType: 'distribution', fn: genOuterShapeDistribution },
  { ruleType: 'progression', fn: genOuterShapeProgression },
];
const FILL_RULES: TaggedFactory[] = [{ ruleType: 'distribution', fn: genFillStyleDistribution }];
const CORNER_RULES: TaggedFactory[] = [
  { ruleType: 'rotation', fn: genCornerDotsRotation },
  { ruleType: 'overlay', fn: () => genCornerDotsBitmask('overlay') },
  { ruleType: 'xor', fn: () => genCornerDotsBitmask('xor') },
];
const CENTER_RULES: TaggedFactory[] = [
  { ruleType: 'progression', fn: genInnerDotsProgression },
  { ruleType: 'distribution', fn: genInnerDotsDistribution },
  { ruleType: 'rotation', fn: genInnerArrowRotation },
  { ruleType: 'distribution', fn: genInnerShapeDistribution },
  { ruleType: 'progression', fn: genInnerShapeSizeProgression },
  { ruleType: 'overlay', fn: () => genInnerSpokesBitmask('overlay') },
  { ruleType: 'xor', fn: () => genInnerSpokesBitmask('xor') },
];

function selectRuleFactories(difficulty: Difficulty, focusRule?: RuleType): (() => RuleLayerResult)[] {
  const allGroups = [OUTER_SHAPE_RULES, FILL_RULES, CORNER_RULES, CENTER_RULES];

  if (focusRule) {
    // Pick a group that supports focusRule
    const matchingEntries: { groupIdx: number; factory: TaggedFactory }[] = [];
    allGroups.forEach((grp, idx) => {
      for (const f of grp) {
        if (f.ruleType === focusRule) {
          matchingEntries.push({ groupIdx: idx, factory: f });
        }
      }
    });
    if (matchingEntries.length > 0) {
      const anchor = pick(matchingEntries);
      if (difficulty === 'easy') return [anchor.factory.fn];
      const otherGroups = allGroups.filter((_, idx) => idx !== anchor.groupIdx);
      const pickedOthers = shuffle(otherGroups).slice(0, difficulty === 'medium' ? 1 : 2);
      return [anchor.factory.fn, ...pickedOthers.map((g) => pick(g).fn)];
    }
  }

  if (difficulty === 'easy') {
    const all = [...OUTER_SHAPE_RULES, ...FILL_RULES, ...CORNER_RULES, ...CENTER_RULES];
    return [pick(all).fn];
  }

  if (difficulty === 'medium') {
    const chosenGroups = shuffle(allGroups).slice(0, 2);
    return chosenGroups.map((g) => pick(g).fn);
  }

  // Hard: 3 independent simultaneous layers
  const chosenGroups = shuffle(allGroups).slice(0, 3);
  return chosenGroups.map((g) => pick(g).fn);
}

/**
 * Generates a mathematically unambiguous 3x3 Raven/Cattell matrix puzzle
 * with 1 unique correct answer and (optionCount - 1) distinct distractors.
 */
export function generatePuzzle(
  difficulty: Difficulty,
  optionCount: OptionCount = 5,
  focusRule?: RuleType
): Puzzle {
  const factories = selectRuleFactories(difficulty, focusRule);
  const layerResults = factories.map((fn) => fn());

  const hasOuterShapeRule = layerResults.some((l) => l.layer === 'outerShape');
  const hasFillRule = layerResults.some((l) => l.layer === 'fillStyle');
  const hasInnerShapeRule = layerResults.some((l) => l.layer === 'innerShape');
  const hasInnerShapeSizeRule = layerResults.some((l) => l.layer === 'innerShapeSize');

  const fixedOuterShape: OuterShape | undefined =
    !hasOuterShapeRule && hasFillRule ? pick(['square', 'circle', 'hexagon']) : undefined;

  const fixedInnerShape: OuterShape | undefined =
    !hasInnerShapeRule && hasInnerShapeSizeRule ? pick(['triangle', 'square', 'diamond']) : undefined;

  const grid: CellState[] = [];
  for (let i = 0; i < 9; i++) {
    let cell: CellState = {};
    if (fixedOuterShape) cell.outerShape = fixedOuterShape;
    if (fixedInnerShape) cell.innerShape = fixedInnerShape;
    for (const lr of layerResults) {
      cell = lr.apply(cell, lr.values[i]);
    }
    if (cell.outerShape && !cell.fillStyle) {
      cell.fillStyle = 'hollow';
    }
    if (cell.innerShape && !cell.innerShapeSize) {
      cell.innerShapeSize = 'md';
    }
    grid.push(cell);
  }

  const correctCell = grid[8];
  const seen = new Set<string>([serializeCell(correctCell)]);
  const distractors: CellState[] = [];

  // Phase 1a: Opposite-operator trap for XOR / Overlay
  for (const lr of layerResults) {
    if (distractors.length >= optionCount - 1) break;
    if (lr.ruleType === 'xor' || lr.ruleType === 'overlay') {
      // Try row-wise or col-wise opposite depending on values
      const opVal1 = (lr.values[6] as number) | (lr.values[7] as number);
      const opVal2 = (lr.values[6] as number) ^ (lr.values[7] as number);
      const oppositeVal = lr.ruleType === 'xor' ? opVal1 : opVal2;
      if (oppositeVal !== 0) {
        const trap = lr.apply({ ...correctCell }, oppositeVal);
        const key = serializeCell(trap);
        if (!seen.has(key)) {
          seen.add(key);
          distractors.push(trap);
        }
      }
    }
  }

  // Phase 1b: Compound multi-rule traps — break exactly 1 rule per layer first
  for (const lr of shuffle(layerResults)) {
    if (distractors.length >= optionCount - 1) break;
    const altChoices = shuffle(lr.domain).filter((v) => v !== lr.values[8]);
    for (const altVal of altChoices) {
      const candidate = lr.apply({ ...correctCell }, altVal);
      const key = serializeCell(candidate);
      if (!seen.has(key)) {
        seen.add(key);
        distractors.push(candidate);
        break;
      }
    }
  }

  // Phase 2: Further single/multi-layer mutations across active layers
  let guard = 0;
  while (distractors.length < optionCount - 1 && guard < 300) {
    guard++;
    const numMutations = guard < 120 ? 1 : randInt(1, layerResults.length);
    const chosenLayers = shuffle(layerResults).slice(0, numMutations);
    let candidate: CellState = { ...correctCell };
    for (const lr of chosenLayers) {
      const altVal = pick(lr.domain);
      candidate = lr.apply(candidate, altVal);
    }
    if (candidate.outerShape && !candidate.fillStyle) {
      candidate.fillStyle = 'hollow';
    }
    if (candidate.innerShape && !candidate.innerShapeSize) {
      candidate.innerShapeSize = 'md';
    }
    const key = serializeCell(candidate);
    if (!seen.has(key)) {
      seen.add(key);
      distractors.push(candidate);
    }
  }

  // Phase 3: Fallback if domain of single-layer was smaller than optionCount (e.g. 8 options on Easy)
  if (distractors.length < optionCount - 1) {
    const fallbackShapes: OuterShape[] = ['circle', 'square', 'triangle', 'diamond', 'pentagon', 'hexagon'];
    const fallbackFills: FillStyle[] = ['hollow', 'striped', 'solid'];
    let fbGuard = 0;
    while (distractors.length < optionCount - 1 && fbGuard < 300) {
      fbGuard++;
      const candidate: CellState = { ...correctCell };
      const lr = layerResults[0];
      if (lr.layer === 'outerShape') {
        candidate.outerShape = pick(fallbackShapes);
        if (fbGuard > 80) candidate.fillStyle = pick(fallbackFills);
      } else if (lr.layer === 'fillStyle') {
        candidate.outerShape = pick(fallbackShapes);
        candidate.fillStyle = pick(fallbackFills);
      } else if (lr.layer === 'innerShape') {
        candidate.innerShape = pick(fallbackShapes);
        if (fbGuard > 80) candidate.innerShapeSize = pick(['sm', 'md', 'lg'] as const);
      } else if (lr.layer === 'innerShapeSize') {
        candidate.innerShapeSize = pick(['sm', 'md', 'lg'] as const);
        if (fbGuard > 60) candidate.innerShape = pick(fallbackShapes);
      } else if (lr.layer === 'innerDots') {
        candidate.innerDots = randInt(1, 6);
        if (fbGuard > 80) candidate.outerShape = pick(fallbackShapes);
      } else if (lr.layer === 'cornerDots') {
        candidate.cornerDots = randInt(1, 15);
      } else if (lr.layer === 'innerSpokes') {
        candidate.innerSpokes = randInt(1, 255);
      } else if (lr.layer === 'innerArrow') {
        candidate.innerArrow = randInt(0, 7);
      }
      if (candidate.outerShape && !candidate.fillStyle) {
        candidate.fillStyle = 'hollow';
      }
      if (candidate.innerShape && !candidate.innerShapeSize) {
        candidate.innerShapeSize = 'md';
      }
      const key = serializeCell(candidate);
      if (!seen.has(key)) {
        seen.add(key);
        distractors.push(candidate);
      }
    }
  }

  const allOptions = shuffle([correctCell, ...distractors]);
  const correctKey = serializeCell(correctCell);
  const correctIndex = allOptions.findIndex((o) => serializeCell(o) === correctKey);

  const rules: ActiveRuleSpec[] = layerResults.map((lr) => ({
    layer: lr.layer,
    ruleType: lr.ruleType,
    explanationCs: lr.explanationCs,
    explanationEn: lr.explanationEn,
  }));

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    difficulty,
    grid,
    options: allOptions,
    correctIndex,
    rules,
  };
}
