import React from 'react';
import { TRANSLATIONS } from '../i18n/translations';
import type { ExamHistoryEntry, Language } from '../types/matrix';

interface IqScoreboardProps {
  history: ExamHistoryEntry[];
  lang: Language;
  onClear: () => void;
  onStartExam: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const IqScoreboard: React.FC<IqScoreboardProps> = ({
  history,
  lang,
  onClear,
  onStartExam,
}) => {
  const t = TRANSLATIONS[lang];

  if (history.length === 0) {
    return (
      <section className="exam-summary">
        <div className="summary-card">
          <h2 style={{ margin: '0 0 10px', fontSize: 20 }}>{t.scoreboardTitle}</h2>
          <p style={{ margin: '0 0 16px', color: 'var(--muted)' }}>{t.scoreboardEmpty}</p>
          <button type="button" className="next-btn" onClick={onStartExam}>
            {t.exam}
          </button>
        </div>
      </section>
    );
  }

  const bestIq = Math.max(...history.map((h) => h.estimatedIq));
  const avgIq = Math.round(
    history.reduce((acc, h) => acc + h.estimatedIq, 0) / history.length
  );

  // Chart geometry (chronological order: oldest -> newest)
  const chronological = [...history].reverse();
  const W = 680;
  const H = 180;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 26;
  const minIq = 70;
  const maxIq = 150;

  const toX = (idx: number) => {
    if (chronological.length === 1) return (padL + W - padR) / 2;
    return padL + (idx / (chronological.length - 1)) * (W - padL - padR);
  };
  const toY = (iq: number) =>
    padT + ((maxIq - Math.max(minIq, Math.min(maxIq, iq))) / (maxIq - minIq)) * (H - padT - padB);

  const y130 = toY(130);
  const y100 = toY(100);
  const polylinePts = chronological
    .map((entry, idx) => `${toX(idx).toFixed(1)},${toY(entry.estimatedIq).toFixed(1)}`)
    .join(' ');

  return (
    <section className="exam-summary">
      <div className="summary-card">
        <div className="feedback-header">
          <h2 style={{ margin: 0, fontSize: 20 }}>{t.scoreboardTitle}</h2>
          <button type="button" className="reset-btn" onClick={onClear}>
            {t.scoreboardClear}
          </button>
        </div>

        <div className="summary-grid">
          <div className="summary-metric">
            <div className="summary-metric-label">{t.scoreboardBestIq}</div>
            <div className="summary-metric-val">
              {bestIq}
              {bestIq >= 130 && (
                <span style={{ fontSize: 12, marginLeft: 8, color: 'var(--correct)' }}>
                  ★ 130+
                </span>
              )}
            </div>
          </div>
          <div className="summary-metric">
            <div className="summary-metric-label">{t.scoreboardAvgIq}</div>
            <div className="summary-metric-val">{avgIq}</div>
          </div>
          <div className="summary-metric">
            <div className="summary-metric-label">{t.scoreboardTestsCount}</div>
            <div className="summary-metric-val">{history.length}</div>
          </div>
        </div>

        {/* Minimalist SVG Trend Chart */}
        <div style={{ marginTop: 20 }}>
          <div className="explanation-title">{t.scoreboardTrend}</div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            style={{ width: '100%', maxWidth: W, border: '1.5px solid #000', background: '#fff' }}
          >
            {/* Reference lines: 100 and 130 */}
            <line
              x1={padL}
              y1={y100}
              x2={W - padR}
              y2={y100}
              stroke="#d4d4d4"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text x={6} y={y100 + 4} fontSize="10" fill="#737373" fontWeight="700">
              100
            </text>

            <line
              x1={padL}
              y1={y130}
              x2={W - padR}
              y2={y130}
              stroke="#15803d"
              strokeWidth="1.5"
              strokeDasharray="5 3"
            />
            <text x={6} y={y130 + 4} fontSize="10" fill="#15803d" fontWeight="800">
              130
            </text>

            {chronological.length > 1 && (
              <polyline
                fill="none"
                stroke="#000000"
                strokeWidth="2.2"
                points={polylinePts}
              />
            )}

            {chronological.map((entry, idx) => {
              const cx = toX(idx);
              const cy = toY(entry.estimatedIq);
              const pass = entry.estimatedIq >= 130;
              return (
                <g key={entry.id}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={4.5}
                    fill={pass ? '#15803d' : '#000000'}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  <text
                    x={cx}
                    y={cy - 9}
                    fontSize="10"
                    fontWeight="800"
                    textAnchor="middle"
                    fill={pass ? '#15803d' : '#000000'}
                  >
                    {entry.estimatedIq}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12, marginBottom: 0 }}>
          {t.examIqNote}
        </p>

        {/* History Table */}
        <div style={{ overflowX: 'auto', marginTop: 18 }}>
          <table className="history-table">
            <thead>
              <tr>
                <th>{t.scoreboardDate}</th>
                <th>{t.scoreboardRaw}</th>
                <th>{t.examEstIq}</th>
                <th>{t.scoreboardTime}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.dateIso).toLocaleString(lang === 'cs' ? 'cs-CZ' : 'en-US')}</td>
                  <td>
                    {entry.score} / {entry.total} ({entry.pct}%)
                  </td>
                  <td>
                    <strong style={{ color: entry.estimatedIq >= 130 ? 'var(--correct)' : '#000' }}>
                      {entry.estimatedIq}
                    </strong>
                  </td>
                  <td>{formatDuration(entry.timeUsedSec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
