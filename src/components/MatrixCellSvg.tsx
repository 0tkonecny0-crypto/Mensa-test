import React, { useId } from 'react';
import type { CellState, InnerShapeSize, OuterShape } from '../types/matrix';

interface MatrixCellSvgProps {
  cell: CellState;
  className?: string;
}

function regularPolygonPoints(cx: number, cy: number, r: number, sides: number, offsetDeg = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const rad = ((offsetDeg + (360 / sides) * i) * Math.PI) / 180;
    const x = cx + r * Math.cos(rad);
    const y = cy + r * Math.sin(rad);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

const DOT_LAYOUTS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [42, 50],
    [58, 50],
  ],
  3: [
    [50, 42],
    [42, 56],
    [58, 56],
  ],
  4: [
    [42, 42],
    [58, 42],
    [42, 58],
    [58, 58],
  ],
  5: [
    [41, 41],
    [59, 41],
    [50, 50],
    [41, 59],
    [59, 59],
  ],
  6: [
    [39, 43],
    [50, 43],
    [61, 43],
    [39, 57],
    [50, 57],
    [61, 57],
  ],
};

const CORNER_COORDS: [number, number][] = [
  [13, 13], // 0: TL
  [87, 13], // 1: TR
  [87, 87], // 2: BR
  [13, 87], // 3: BL
];

function renderShapeAt(shape: OuterShape, r: number, fill: string, stroke: string, strokeWidth: number) {
  const common = {
    fill,
    stroke,
    strokeWidth,
    strokeLinejoin: 'miter' as const,
  };

  switch (shape) {
    case 'circle':
      return <circle cx={50} cy={50} r={r} {...common} />;
    case 'square':
      return <rect x={50 - r * 0.92} y={50 - r * 0.92} width={r * 1.84} height={r * 1.84} {...common} />;
    case 'triangle':
      return <polygon points={regularPolygonPoints(50, 50 + r * 0.1, r * 1.05, 3, -90)} {...common} />;
    case 'diamond':
      return (
        <polygon
          points={`50,${50 - r * 1.08} ${50 + r * 1.08},50 50,${50 + r * 1.08} ${50 - r * 1.08},50`}
          {...common}
        />
      );
    case 'pentagon':
      return <polygon points={regularPolygonPoints(50, 50 + r * 0.04, r, 5, -90)} {...common} />;
    case 'hexagon':
      return <polygon points={regularPolygonPoints(50, 50, r, 6, -90)} {...common} />;
  }
}

const INNER_RADII_WITH_OUTER: Record<InnerShapeSize, number> = {
  sm: 6.5,
  md: 11,
  lg: 15.5,
};

const INNER_RADII_STANDALONE: Record<InnerShapeSize, number> = {
  sm: 9,
  md: 16.5,
  lg: 25,
};

export const MatrixCellSvg: React.FC<MatrixCellSvgProps> = ({ cell, className }) => {
  const rawId = useId();
  const patternId = `stripe-${rawId.replace(/:/g, '')}`;

  const hasOuter = Boolean(cell.outerShape);
  const fillStyle = cell.fillStyle ?? 'hollow';
  const isSolid = hasOuter && fillStyle === 'solid';
  const isStriped = hasOuter && fillStyle === 'striped';

  const outerFill =
    fillStyle === 'solid'
      ? '#000000'
      : fillStyle === 'striped'
        ? `url(#${patternId})`
        : '#FFFFFF';

  // High-contrast foreground for center elements
  const fg = isSolid ? '#FFFFFF' : '#000000';
  const spokeLen = hasOuter ? 14.5 : 27;

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={patternId}
          width="7"
          height="7"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="7" height="7" fill="#FFFFFF" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="#000000" strokeWidth="2.4" />
        </pattern>
      </defs>

      <rect x="0" y="0" width="100" height="100" fill="#FFFFFF" />

      {/* Layer 1 & 2: Outer Shape + Fill */}
      {cell.outerShape && renderShapeAt(cell.outerShape, 26.5, outerFill, '#000000', 3)}

      {/* Layer 3c: Nested Inner Shape */}
      {cell.innerShape &&
        renderShapeAt(
          cell.innerShape,
          hasOuter
            ? INNER_RADII_WITH_OUTER[cell.innerShapeSize ?? 'md']
            : INNER_RADII_STANDALONE[cell.innerShapeSize ?? 'md'],
          isSolid ? '#000000' : '#FFFFFF',
          fg,
          2.6
        )}

      {/* Layer 4: Corner Dots (outside outer shape) */}
      {cell.cornerDots !== undefined &&
        CORNER_COORDS.map(([cx, cy], idx) =>
          cell.cornerDots! & (1 << idx) ? (
            <circle key={idx} cx={cx} cy={cy} r={4.5} fill="#000000" />
          ) : null
        )}

      {/* Layer 3a: Inner Radial Spokes */}
      {cell.innerSpokes !== undefined && cell.innerSpokes > 0 && (
        <g>
          {Array.from({ length: 8 }).map((_, dir) => {
            if (!(cell.innerSpokes! & (1 << dir))) return null;
            const rad = ((dir * 45 - 90) * Math.PI) / 180;
            const x2 = 50 + spokeLen * Math.cos(rad);
            const y2 = 50 + spokeLen * Math.sin(rad);
            return (
              <React.Fragment key={dir}>
                {isStriped && (
                  <line
                    x1={50}
                    y1={50}
                    x2={x2}
                    y2={y2}
                    stroke="#FFFFFF"
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                )}
                <line
                  x1={50}
                  y1={50}
                  x2={x2}
                  y2={y2}
                  stroke={fg}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              </React.Fragment>
            );
          })}
          {isStriped && <circle cx={50} cy={50} r={4.5} fill="#FFFFFF" />}
          <circle cx={50} cy={50} r={2.6} fill={fg} />
        </g>
      )}

      {/* Layer 3b: Rotating Inner Arrow */}
      {cell.innerArrow !== undefined && (
        <g transform={`rotate(${cell.innerArrow * 45} 50 50)`}>
          {isStriped && (
            <>
              <line
                x1={50}
                y1={hasOuter ? 63 : 72}
                x2={50}
                y2={hasOuter ? 39 : 31}
                stroke="#FFFFFF"
                strokeWidth={6.5}
                strokeLinecap="round"
              />
              <polygon
                points={hasOuter ? '50,32 41,45 59,45' : '50,23 39,40 61,40'}
                fill="#FFFFFF"
              />
            </>
          )}
          <line
            x1={50}
            y1={hasOuter ? 62 : 71}
            x2={50}
            y2={hasOuter ? 41 : 33}
            stroke={fg}
            strokeWidth={3.2}
            strokeLinecap="round"
          />
          <polygon
            points={hasOuter ? '50,34 43,44 57,44' : '50,26 41,39 59,39'}
            fill={fg}
          />
        </g>
      )}

      {/* Layer 5: Inner Dots */}
      {cell.innerDots !== undefined &&
        cell.innerDots > 0 &&
        (DOT_LAYOUTS[cell.innerDots] ?? DOT_LAYOUTS[5]).map(([dx, dy], idx) => (
          <React.Fragment key={idx}>
            {isStriped && <circle cx={dx} cy={dy} r={5.4} fill="#FFFFFF" />}
            <circle cx={dx} cy={dy} r={hasOuter ? 3.5 : 4.5} fill={fg} />
          </React.Fragment>
        ))}
    </svg>
  );
};
