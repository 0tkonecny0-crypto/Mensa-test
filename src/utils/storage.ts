import type { ExamHistoryEntry, RuleType, SessionStats } from '../types/matrix';

const STATS_KEY = '@raven_trainer:session_stats_v1';
const HISTORY_KEY = '@raven_trainer:exam_history_v1';

export function createEmptyStats(): SessionStats {
  return {
    totalAnswered: 0,
    totalCorrect: 0,
    totalTimeMs: 0,
    byRule: {
      distribution: { attempts: 0, correct: 0 },
      progression: { attempts: 0, correct: 0 },
      rotation: { attempts: 0, correct: 0 },
      overlay: { attempts: 0, correct: 0 },
      xor: { attempts: 0, correct: 0 },
    },
  };
}

export function loadSessionStats(): SessionStats {
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw) as SessionStats;
    if (!parsed || typeof parsed.totalAnswered !== 'number' || !parsed.byRule) {
      return createEmptyStats();
    }
    return {
      ...createEmptyStats(),
      ...parsed,
      byRule: {
        ...createEmptyStats().byRule,
        ...parsed.byRule,
      },
    };
  } catch {
    return createEmptyStats();
  }
}

export function saveSessionStats(stats: SessionStats): void {
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExamHistory(): ExamHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExamHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveExamHistory(entries: ExamHistoryEntry[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Estimates IQ on the Mensa ČR scale (mean = 100, SD = 15, admission threshold = 130).
 * Note: Official Mensa ČR tests use proprietary age-adjusted norm tables.
 */
export function estimateMensaCzechIq(correct: number, total: number): number {
  if (total <= 0) return 100;
  const ratio = correct / total;
  const z = (ratio - 0.5) / 0.165;
  const iq = Math.round(100 + 15 * z);
  return Math.max(70, Math.min(148, iq));
}

export function findWeakestRule(stats: SessionStats): RuleType | undefined {
  const rules: RuleType[] = ['distribution', 'progression', 'rotation', 'overlay', 'xor'];
  let weakest: RuleType | undefined;
  let lowestAcc = Infinity;

  for (const r of rules) {
    const rs = stats.byRule[r];
    if (rs.attempts === 0) continue;
    const acc = rs.correct / rs.attempts;
    if (acc < lowestAcc) {
      lowestAcc = acc;
      weakest = r;
    }
  }
  return weakest;
}
