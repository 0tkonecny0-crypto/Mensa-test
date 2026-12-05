import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IqScoreboard } from './components/IqScoreboard';
import { MatrixCellSvg } from './components/MatrixCellSvg';
import { generatePuzzle } from './engine/generator';
import { TRANSLATIONS } from './i18n/translations';
import type {
  Difficulty,
  ExamHistoryEntry,
  FocusRuleOption,
  Language,
  OptionCount,
  Puzzle,
  RuleType,
  SessionStats,
} from './types/matrix';
import {
  createEmptyStats,
  estimateMensaCzechIq,
  findWeakestRule,
  loadExamHistory,
  loadSessionStats,
  saveExamHistory,
  saveSessionStats,
} from './utils/storage';

type ActiveView = 'practice' | 'exam' | 'scoreboard';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
const RULE_TYPES: RuleType[] = ['distribution', 'progression', 'rotation', 'overlay', 'xor'];
const EXAM_TOTAL_QUESTIONS = 35;
const EXAM_DURATION_SEC = 25 * 60;
const PRACTICE_TARGET_SEC = 42;

function formatTimeMMSS(totalSec: number): string {
  const clamped = Math.max(0, totalSec);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getGithubExeDownloadUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return null;
  if (host.endsWith('.github.io')) {
    const owner = host.split('.')[0];
    const repo = window.location.pathname.split('/').filter(Boolean)[0];
    if (owner && repo) {
      return `https://github.com/${owner}/${repo}/releases/latest/download/RavenMatricesTrainer.exe`;
    }
  }
  return 'https://github.com/0tkonecny0-crypto/Mensa-test/releases/latest/download/RavenMatricesTrainer.exe';
}

function buildExamPuzzles(optionCount: OptionCount): Puzzle[] {
  const puzzles: Puzzle[] = [];
  for (let i = 0; i < EXAM_TOTAL_QUESTIONS; i++) {
    const diff: Difficulty = i < 10 ? 'easy' : i < 23 ? 'medium' : 'hard';
    puzzles.push(generatePuzzle(diff, optionCount));
  }
  return puzzles;
}

export function App() {
  const [lang, setLang] = useState<Language>('cs');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [view, setView] = useState<ActiveView>('practice');
  const [optionCount, setOptionCount] = useState<OptionCount>(5);
  const [focusRule, setFocusRule] = useState<FocusRuleOption>('all');

  // Persistent stats & IQ history
  const [stats, setStats] = useState<SessionStats>(() => loadSessionStats());
  const [examHistory, setExamHistory] = useState<ExamHistoryEntry[]>(() => loadExamHistory());

  // Practice state
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generatePuzzle('medium', 5));
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [practiceElapsedSec, setPracticeElapsedSec] = useState<number>(0);
  const questionStartRef = useRef<number>(Date.now());

  // Exam state
  const [examPuzzles, setExamPuzzles] = useState<Puzzle[]>([]);
  const [examIndex, setExamIndex] = useState<number>(0);
  const [examAnswers, setExamAnswers] = useState<(number | null)[]>([]);
  const [examFlagged, setExamFlagged] = useState<boolean[]>([]);
  const [examSecondsLeft, setExamSecondsLeft] = useState<number>(EXAM_DURATION_SEC);
  const [examFinished, setExamFinished] = useState<boolean>(false);
  const examSavedRef = useRef<boolean>(false);

  const t = TRANSLATIONS[lang];

  const resolveTargetRule = useCallback(
    (opt: FocusRuleOption, currentStats: SessionStats): RuleType | undefined => {
      if (opt === 'all') return undefined;
      if (opt === 'weakest') return findWeakestRule(currentStats);
      return opt;
    },
    []
  );

  const loadNextPracticePuzzle = useCallback(
    (
      nextDiff: Difficulty = difficulty,
      nextOpts: OptionCount = optionCount,
      nextFocus: FocusRuleOption = focusRule,
      currentStats: SessionStats = stats
    ) => {
      const targetRule = resolveTargetRule(nextFocus, currentStats);
      setPuzzle(generatePuzzle(nextDiff, nextOpts, targetRule));
      setSelectedIndex(null);
      setPracticeElapsedSec(0);
      questionStartRef.current = Date.now();
    },
    [difficulty, optionCount, focusRule, stats, resolveTargetRule]
  );

  const startExam = useCallback(
    (opts: OptionCount = optionCount) => {
      setView('exam');
      setExamPuzzles(buildExamPuzzles(opts));
      setExamIndex(0);
      setExamAnswers(new Array(EXAM_TOTAL_QUESTIONS).fill(null));
      setExamFlagged(new Array(EXAM_TOTAL_QUESTIONS).fill(false));
      setExamSecondsLeft(EXAM_DURATION_SEC);
      setExamFinished(false);
      examSavedRef.current = false;
      questionStartRef.current = Date.now();
    },
    [optionCount]
  );

  // Save stats to localStorage whenever they change
  useEffect(() => {
    saveSessionStats(stats);
  }, [stats]);

  // Practice live per-question timer
  useEffect(() => {
    if (view !== 'practice' || selectedIndex !== null) return;
    const id = window.setInterval(() => {
      setPracticeElapsedSec(Math.floor((Date.now() - questionStartRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [view, selectedIndex]);

  // Exam countdown timer
  useEffect(() => {
    if (view !== 'exam' || examFinished) return;
    const timer = window.setInterval(() => {
      setExamSecondsLeft((prev) => {
        if (prev <= 1) {
          setExamFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [view, examFinished]);

  // Compute & persist exam summary when exam finishes
  const examSummary = useMemo(() => {
    if (!examFinished || examPuzzles.length === 0) return null;
    const total = examPuzzles.length;
    const correct = examPuzzles.filter((p, i) => examAnswers[i] === p.correctIndex).length;
    const pct = Math.round((correct / total) * 100);
    const estimatedIq = estimateMensaCzechIq(correct, total);
    const timeUsedSec = EXAM_DURATION_SEC - examSecondsLeft;

    const byRule: Record<RuleType, { attempts: number; correct: number }> = {
      distribution: { attempts: 0, correct: 0 },
      progression: { attempts: 0, correct: 0 },
      rotation: { attempts: 0, correct: 0 },
      overlay: { attempts: 0, correct: 0 },
      xor: { attempts: 0, correct: 0 },
    };

    examPuzzles.forEach((p, i) => {
      const ok = examAnswers[i] === p.correctIndex;
      for (const r of p.rules) {
        byRule[r.ruleType].attempts += 1;
        if (ok) byRule[r.ruleType].correct += 1;
      }
    });

    const missed = examPuzzles
      .map((p, i) => ({ puzzle: p, selectedIndex: examAnswers[i], num: i + 1 }))
      .filter((item) => item.selectedIndex !== item.puzzle.correctIndex);

    return { total, correct, pct, estimatedIq, timeUsedSec, byRule, missed };
  }, [examFinished, examPuzzles, examAnswers, examSecondsLeft]);

  useEffect(() => {
    if (!examFinished || !examSummary || examSavedRef.current) return;
    examSavedRef.current = true;
    const entry: ExamHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dateIso: new Date().toISOString(),
      score: examSummary.correct,
      total: examSummary.total,
      pct: examSummary.pct,
      estimatedIq: examSummary.estimatedIq,
      timeUsedSec: examSummary.timeUsedSec,
      byRule: examSummary.byRule,
    };
    setExamHistory((prev) => {
      const next = [entry, ...prev].slice(0, 50);
      saveExamHistory(next);
      return next;
    });
  }, [examFinished, examSummary]);

  const handleDifficultyChange = (nextDiff: Difficulty) => {
    setDifficulty(nextDiff);
    if (view === 'practice') {
      loadNextPracticePuzzle(nextDiff, optionCount, focusRule, stats);
    }
  };

  const handleOptionCountChange = (nextCount: OptionCount) => {
    setOptionCount(nextCount);
    if (view === 'practice') {
      loadNextPracticePuzzle(difficulty, nextCount, focusRule, stats);
    } else if (view === 'exam') {
      startExam(nextCount);
    }
  };

  const handleFocusRuleChange = (nextFocus: FocusRuleOption) => {
    setFocusRule(nextFocus);
    if (view === 'practice') {
      loadNextPracticePuzzle(difficulty, optionCount, nextFocus, stats);
    }
  };

  const handlePracticeSelect = useCallback(
    (idx: number) => {
      if (selectedIndex !== null) return;
      const elapsed = Math.max(100, Date.now() - questionStartRef.current);
      const isCorrect = idx === puzzle.correctIndex;
      setSelectedIndex(idx);

      setStats((prev) => {
        const nextByRule = { ...prev.byRule };
        for (const r of puzzle.rules) {
          const cur = nextByRule[r.ruleType];
          nextByRule[r.ruleType] = {
            attempts: cur.attempts + 1,
            correct: cur.correct + (isCorrect ? 1 : 0),
          };
        }
        return {
          totalAnswered: prev.totalAnswered + 1,
          totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
          totalTimeMs: prev.totalTimeMs + elapsed,
          byRule: nextByRule,
        };
      });
    },
    [selectedIndex, puzzle]
  );

  const handleExamSelect = useCallback(
    (idx: number) => {
      if (examFinished || examPuzzles.length === 0) return;
      setExamAnswers((prev) => {
        const next = [...prev];
        next[examIndex] = idx;
        return next;
      });
      if (examIndex + 1 < examPuzzles.length) {
        setExamIndex(examIndex + 1);
      }
    },
    [examFinished, examPuzzles.length, examIndex]
  );

  const toggleExamFlag = () => {
    setExamFlagged((prev) => {
      const next = [...prev];
      next[examIndex] = !next[examIndex];
      return next;
    });
  };

  const activePuzzle = view === 'practice' ? puzzle : examPuzzles[examIndex] ?? puzzle;

  // Keyboard shortcuts: 1-8, A-H, Enter/Space, Esc (reset stats in practice)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (view === 'scoreboard') return;
      if (view === 'exam' && examFinished) return;

      const key = e.key.toUpperCase();
      let chosenIdx = -1;

      if (key >= '1' && key <= String(activePuzzle.options.length)) {
        chosenIdx = Number(key) - 1;
      } else {
        const letterIdx = OPTION_LETTERS.indexOf(key as (typeof OPTION_LETTERS)[number]);
        if (letterIdx >= 0 && letterIdx < activePuzzle.options.length) {
          chosenIdx = letterIdx;
        }
      }

      if (chosenIdx >= 0) {
        e.preventDefault();
        if (view === 'practice') {
          handlePracticeSelect(chosenIdx);
        } else {
          handleExamSelect(chosenIdx);
        }
        return;
      }

      if ((e.key === 'Enter' || e.key === ' ') && view === 'practice' && selectedIndex !== null) {
        e.preventDefault();
        loadNextPracticePuzzle();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    examFinished,
    activePuzzle.options.length,
    selectedIndex,
    handlePracticeSelect,
    handleExamSelect,
    loadNextPracticePuzzle,
  ]);

  const accuracyPct =
    stats.totalAnswered > 0 ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;
  const avgTimeSec =
    stats.totalAnswered > 0 ? (stats.totalTimeMs / stats.totalAnswered / 1000).toFixed(1) : '0.0';

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="top-bar">
        <div className="brand">
          <span className="brand-title">{t.title}</span>
          <span className="brand-sub">{t.subtitle}</span>
        </div>

        <div className="controls-row">
          {/* Difficulty */}
          <div className="segmented" role="group" aria-label={t.difficulty}>
            {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                className={difficulty === d ? 'active' : ''}
                disabled={view === 'exam'}
                onClick={() => handleDifficultyChange(d)}
              >
                {t.difficulties[d]}
              </button>
            ))}
          </div>

          {/* Mode / View */}
          <div className="segmented" role="group" aria-label={t.mode}>
            <button
              type="button"
              className={view === 'practice' ? 'active' : ''}
              onClick={() => setView('practice')}
            >
              {t.practice}
            </button>
            <button
              type="button"
              className={view === 'exam' ? 'active' : ''}
              onClick={() => startExam(optionCount)}
            >
              {t.exam}
            </button>
            <button
              type="button"
              className={view === 'scoreboard' ? 'active' : ''}
              onClick={() => setView('scoreboard')}
            >
              {t.scoreboardBtn}
            </button>
          </div>

          {/* Option Count (5 / 6 / 8) */}
          <div className="segmented" role="group" aria-label={t.optionsLabel}>
            {([5, 6, 8] as OptionCount[]).map((cnt) => (
              <button
                key={cnt}
                type="button"
                className={optionCount === cnt ? 'active' : ''}
                onClick={() => handleOptionCountChange(cnt)}
              >
                {cnt}
              </button>
            ))}
          </div>

          {/* Language Toggle */}
          <div className="segmented" role="group" aria-label="Language">
            <button
              type="button"
              className={lang === 'cs' ? 'active' : ''}
              onClick={() => setLang('cs')}
            >
              CZ
            </button>
            <button
              type="button"
              className={lang === 'en' ? 'active' : ''}
              onClick={() => setLang('en')}
            >
              EN
            </button>
          </div>

          {/* Download .exe (hidden when already running in Electron) */}
          {!navigator.userAgent.toLowerCase().includes('electron') && (
            <button
              type="button"
              className="lang-btn"
              onClick={() => {
                const url = getGithubExeDownloadUrl();
                if (url) {
                  window.open(url, '_blank', 'noopener,noreferrer');
                } else {
                  window.alert(t.downloadExeLocalMsg);
                }
              }}
            >
              ⬇ {t.downloadExe}
            </button>
          )}
        </div>
      </header>

      {/* Practice Session Stats Bar */}
      {view === 'practice' && (
        <div className="stats-bar">
          <div className="stats-group">
            <span className="stat-item">
              <span className="stat-label">{t.statsSolved}:</span>
              <span className="stat-val">{stats.totalAnswered}</span>
            </span>
            <span className="stat-item">
              <span className="stat-label">{t.statsAccuracy}:</span>
              <span className="stat-val">{accuracyPct}%</span>
            </span>
            <span className="stat-item">
              <span className="stat-label">{t.statsAvgTime}:</span>
              <span className="stat-val">{avgTimeSec}s</span>
            </span>
            <span
              className={`practice-timer ${practiceElapsedSec > PRACTICE_TARGET_SEC ? 'over' : ''}`}
            >
              {t.targetTimeLabel}: {practiceElapsedSec}s ({t.targetHint})
            </span>
          </div>

          <div className="stats-group">
            <select
              className="focus-select"
              value={focusRule}
              onChange={(e) => handleFocusRuleChange(e.target.value as FocusRuleOption)}
              aria-label="Rule focus"
            >
              <option value="all">{t.focusAll}</option>
              <option value="weakest">{t.focusWeakest}</option>
              {RULE_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {t.ruleNames[rt]}
                </option>
              ))}
            </select>

            <div className="rule-pills">
              {RULE_TYPES.map((rt) => {
                const rs = stats.byRule[rt];
                const pct =
                  rs.attempts > 0 ? `${Math.round((rs.correct / rs.attempts) * 100)}%` : '–';
                return (
                  <span key={rt} className="rule-pill">
                    {t.ruleNames[rt]}: <strong>{pct}</strong>
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              className="reset-btn"
              onClick={() => setStats(createEmptyStats())}
            >
              {t.statsReset}
            </button>
          </div>
        </div>
      )}

      {/* Exam Mode HUD & Navigator Strip */}
      {view === 'exam' && !examFinished && (
        <>
          <div className="exam-hud">
            <span>
              {t.question} {examIndex + 1} / {EXAM_TOTAL_QUESTIONS}
            </span>
            <span className={`exam-timer ${examSecondsLeft <= 120 ? 'urgent' : ''}`}>
              {t.timeLeft}: {formatTimeMMSS(examSecondsLeft)}
            </span>
            <div className="controls-row">
              <button
                type="button"
                className="reset-btn"
                disabled={examIndex === 0}
                onClick={() => setExamIndex((i) => Math.max(0, i - 1))}
              >
                {t.examPrev}
              </button>
              <button
                type="button"
                className="reset-btn"
                disabled={examIndex === EXAM_TOTAL_QUESTIONS - 1}
                onClick={() => setExamIndex((i) => Math.min(EXAM_TOTAL_QUESTIONS - 1, i + 1))}
              >
                {t.examNext}
              </button>
              <button type="button" className="reset-btn" onClick={toggleExamFlag}>
                {examFlagged[examIndex] ? t.examUnflag : t.examFlag}
              </button>
              <button type="button" className="lang-btn" onClick={() => setExamFinished(true)}>
                {t.examFinishEarly}
              </button>
            </div>
          </div>

          <div className="exam-nav-strip" aria-label="Exam question navigator">
            {Array.from({ length: EXAM_TOTAL_QUESTIONS }).map((_, idx) => {
              const isCurrent = idx === examIndex;
              const isAnswered = examAnswers[idx] !== null;
              const isFlagged = examFlagged[idx];
              return (
                <button
                  key={idx}
                  type="button"
                  className={`exam-nav-pill ${isCurrent ? 'current' : ''} ${
                    isAnswered ? 'answered' : ''
                  } ${isFlagged ? 'flagged' : ''}`}
                  onClick={() => setExamIndex(idx)}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Scoreboard View */}
      {view === 'scoreboard' && (
        <IqScoreboard
          history={examHistory}
          lang={lang}
          onClear={() => {
            setExamHistory([]);
            saveExamHistory([]);
          }}
          onStartExam={() => startExam(optionCount)}
        />
      )}

      {/* Exam Summary View */}
      {view === 'exam' && examFinished && examSummary && (
        <section className="exam-summary">
          <div className="summary-card">
            <div className="feedback-header">
              <h2 style={{ margin: 0, fontSize: 20 }}>{t.examFinished}</h2>
              <div className="controls-row">
                <button type="button" className="next-btn" onClick={() => startExam(optionCount)}>
                  {t.examRestart}
                </button>
                <button
                  type="button"
                  className="lang-btn"
                  onClick={() => setView('scoreboard')}
                >
                  {t.scoreboardBtn}
                </button>
                <button
                  type="button"
                  className="lang-btn"
                  onClick={() => setView('practice')}
                >
                  {t.examBackToPractice}
                </button>
              </div>
            </div>

            <div className="summary-grid">
              <div className="summary-metric">
                <div className="summary-metric-label">{t.examEstIq}</div>
                <div
                  className="summary-metric-val"
                  style={{
                    color: examSummary.estimatedIq >= 130 ? 'var(--correct)' : '#000000',
                  }}
                >
                  {examSummary.estimatedIq}
                </div>
                <div style={{ fontSize: 11, marginTop: 4, fontWeight: 700 }}>
                  {examSummary.estimatedIq >= 130 ? t.examMensaPass : t.examMensaBelow}
                </div>
              </div>
              <div className="summary-metric">
                <div className="summary-metric-label">{t.examScore}</div>
                <div className="summary-metric-val">
                  {examSummary.correct} / {EXAM_TOTAL_QUESTIONS} ({examSummary.pct}%)
                </div>
              </div>
              <div className="summary-metric">
                <div className="summary-metric-label">{t.examTimeUsed}</div>
                <div className="summary-metric-val">{formatTimeMMSS(examSummary.timeUsedSec)}</div>
              </div>
            </div>

            <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12, marginBottom: 0 }}>
              {t.examIqNote}
            </p>

            <div style={{ marginTop: 18 }}>
              <div className="explanation-title">{t.examBreakdownByRule}</div>
              <div className="rule-pills">
                {RULE_TYPES.map((rt) => {
                  const rs = examSummary.byRule[rt];
                  const pct =
                    rs.attempts > 0
                      ? `${rs.correct}/${rs.attempts} (${Math.round((rs.correct / rs.attempts) * 100)}%)`
                      : '–';
                  return (
                    <span key={rt} className="rule-pill">
                      {t.ruleNames[rt]}: <strong>{pct}</strong>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="summary-card">
            <div className="explanation-title">{t.examReviewMistakes}</div>
            {examSummary.missed.length === 0 ? (
              <p style={{ margin: 0, fontWeight: 700, color: 'var(--correct)' }}>
                {t.examNoMistakes}
              </p>
            ) : (
              examSummary.missed.map((item) => (
                <div key={item.puzzle.id} className="review-item">
                  <strong>
                    #{item.num} ({t.difficulties[item.puzzle.difficulty]})
                  </strong>
                  <div className="review-row">
                    <div className="mini-matrix">
                      {item.puzzle.grid.slice(0, 8).map((c, idx) => (
                        <div key={idx} className="mini-cell">
                          <MatrixCellSvg cell={c} />
                        </div>
                      ))}
                      <div className="mini-cell">?</div>
                    </div>

                    <div className="review-choice-box">
                      <span>{t.yourAnswer}</span>
                      {item.selectedIndex !== null ? (
                        <div className="review-choice-svg incorrect">
                          <MatrixCellSvg cell={item.puzzle.options[item.selectedIndex]} />
                        </div>
                      ) : (
                        <div className="review-choice-svg unanswered-box">{t.unanswered}</div>
                      )}
                    </div>

                    <div className="review-choice-box">
                      <span>
                        {t.correctAnswer} ({OPTION_LETTERS[item.puzzle.correctIndex]})
                      </span>
                      <div className="review-choice-svg correct">
                        <MatrixCellSvg cell={item.puzzle.options[item.puzzle.correctIndex]} />
                      </div>
                    </div>
                  </div>
                  <ol className="explanation-list" style={{ marginTop: 10 }}>
                    {item.puzzle.rules.map((r, rIdx) => (
                      <li key={rIdx}>{lang === 'cs' ? r.explanationCs : r.explanationEn}</li>
                    ))}
                  </ol>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Main Puzzle Canvas */}
      {(view === 'practice' || (view === 'exam' && !examFinished)) && (
        <main className="puzzle-main">
          <div className="matrix-grid" aria-label="3x3 Progressive Matrix">
            {activePuzzle.grid.slice(0, 8).map((cell, idx) => (
              <div key={idx} className="matrix-cell">
                <MatrixCellSvg cell={cell} />
              </div>
            ))}
            <div className="matrix-cell question-mark" aria-label="Missing cell">
              ?
            </div>
          </div>

          <div className="puzzle-divider" />

          <div className={`options-grid cols-${activePuzzle.options.length}`}>
            {activePuzzle.options.map((opt, idx) => {
              const isPracticeAnswered = view === 'practice' && selectedIndex !== null;
              const isCorrectOpt = idx === activePuzzle.correctIndex;
              const isUserSelected = idx === selectedIndex;
              const isExamSelected = view === 'exam' && examAnswers[examIndex] === idx;

              let stateClass = '';
              if (isPracticeAnswered) {
                if (isCorrectOpt) stateClass = 'correct';
                else if (isUserSelected) stateClass = 'incorrect';
              } else if (isExamSelected) {
                stateClass = 'selected-exam';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  className={`option-btn ${stateClass}`}
                  disabled={isPracticeAnswered}
                  onClick={() =>
                    view === 'practice' ? handlePracticeSelect(idx) : handleExamSelect(idx)
                  }
                  aria-label={`Option ${OPTION_LETTERS[idx]}`}
                >
                  <span className="option-label">{OPTION_LETTERS[idx]}</span>
                  <div className="option-svg-wrap">
                    <MatrixCellSvg cell={opt} />
                  </div>
                </button>
              );
            })}
          </div>

          {view === 'practice' && selectedIndex !== null && (
            <section
              className={`feedback-panel ${
                selectedIndex === puzzle.correctIndex ? 'correct' : 'incorrect'
              }`}
              aria-live="polite"
            >
              <div className="feedback-header">
                <span
                  className={`feedback-status ${
                    selectedIndex === puzzle.correctIndex ? 'correct' : 'incorrect'
                  }`}
                >
                  {selectedIndex === puzzle.correctIndex
                    ? t.correct
                    : `${t.incorrect} — ${t.correctAnswer}: ${OPTION_LETTERS[puzzle.correctIndex]}`}
                </span>

                <button
                  type="button"
                  className="next-btn"
                  onClick={() => loadNextPracticePuzzle()}
                >
                  <span>{t.nextPuzzle}</span>
                  <span className="next-btn-hint">({t.nextHint})</span>
                </button>
              </div>

              <div className="explanation-title">{t.explanationTitle}</div>
              <ol className="explanation-list">
                {puzzle.rules.map((rule, idx) => (
                  <li key={idx}>{lang === 'cs' ? rule.explanationCs : rule.explanationEn}</li>
                ))}
              </ol>
            </section>
          )}
        </main>
      )}
    </div>
  );
}

export default App;
