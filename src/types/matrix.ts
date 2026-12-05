export type Difficulty = 'easy' | 'medium' | 'hard';
export type AppMode = 'practice' | 'exam';
export type Language = 'cs' | 'en';
export type OptionCount = 5 | 6 | 8;

export type RuleType =
  | 'distribution'
  | 'progression'
  | 'rotation'
  | 'overlay'
  | 'xor';

export type FocusRuleOption = 'all' | 'weakest' | RuleType;

export type LayerId =
  | 'outerShape'
  | 'fillStyle'
  | 'cornerDots'
  | 'innerSpokes'
  | 'innerArrow'
  | 'innerDots'
  | 'innerShape'
  | 'innerShapeSize';

export type OuterShape =
  | 'circle'
  | 'square'
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon';

export type FillStyle = 'hollow' | 'striped' | 'solid';
export type InnerShapeSize = 'sm' | 'md' | 'lg';

export interface CellState {
  /** Outer geometric shape; undefined means no outer frame is drawn. */
  outerShape?: OuterShape;
  /** Fill style for outerShape (defaults to 'hollow' when outerShape is present). */
  fillStyle?: FillStyle;
  /** Nested inner shape inside outerShape (Distribution of 3 or Size Progression). */
  innerShape?: OuterShape;
  /** Size of nested innerShape. */
  innerShapeSize?: InnerShapeSize;
  /** 4-bit mask for corner dots: bit 0=TL, 1=TR, 2=BR, 3=BL. */
  cornerDots?: number;
  /** 8-bit mask for radial spokes from center: 0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW. */
  innerSpokes?: number;
  /** Direction index 0..7 (45° steps clockwise from N=0) for rotating arrow. */
  innerArrow?: number;
  /** Count of center dots (1..5). */
  innerDots?: number;
}

export interface ActiveRuleSpec {
  layer: LayerId;
  ruleType: RuleType;
  explanationCs: string;
  explanationEn: string;
}

export interface Puzzle {
  id: string;
  difficulty: Difficulty;
  /** 9 cells in row-major order (index 0..7 shown, index 8 is the target '?'). */
  grid: CellState[];
  /** Generated answer options (length 5, 6, or 8). */
  options: CellState[];
  /** Index of the unique correct answer in `options`. */
  correctIndex: number;
  /** Active rule specifications for explanation and stats tracking. */
  rules: ActiveRuleSpec[];
}

export interface RuleStats {
  attempts: number;
  correct: number;
}

export interface SessionStats {
  totalAnswered: number;
  totalCorrect: number;
  totalTimeMs: number;
  byRule: Record<RuleType, RuleStats>;
}

export interface ExamAnswerRecord {
  puzzle: Puzzle;
  selectedIndex: number | null;
  timeMs: number;
}

export interface ExamHistoryEntry {
  id: string;
  dateIso: string;
  score: number;
  total: number;
  pct: number;
  estimatedIq: number;
  timeUsedSec: number;
  byRule: Record<RuleType, RuleStats>;
}
