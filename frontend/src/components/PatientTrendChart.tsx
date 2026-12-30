import React, { useState } from 'react';

export default function PatientTrendChart({ data }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <div className="relative rounded-lg border border-[#d8decb] bg-[#f3f5ec] px-3.5 py-9 text-center text-[12.5px] text-gray-500">
        Belum ada data tren pada tabel <code>kunjungan_harian</code>.
      </div>
    );
  }

  const width = 340;
  const height = 165;
  const padX = 22;
  const padTop = 20;
  const padBottom = 26;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const maxVal = Math.max(...data.map((d) => d.jumlah_pasien), 10);
  const minVal = 0;

  const points = data.map((d, idx) => {
    const x = data.length === 1 ? width / 2 : padX + (idx / (data.length - 1)) * innerW;
    const ratio = (d.jumlah_pasien - minVal) / (maxVal - minVal || 1);
    const y = padTop + innerH - ratio * innerH;
    return { ...d, x, y };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    padTop + innerH
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const gridLines = [0.2, 0.5, 0.8].map((r) => padTop + innerH * r);
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="relative rounded-lg border border-[#d8decb] bg-[#f3f5ec] p-[6px_4px_2px]">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label="Grafik tren kunjungan pasien"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="patientAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-success)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--color-success)" stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {gridLines.map((y, idx) => (
          <line
            key={idx}
            x1="0"
            x2={width}
            y1={y}
            y2={y}
            stroke="var(--chart-grid)"
            strokeWidth="1"
          />
        ))}

        <line
          x1="0"
          x2={width}
          y1={padTop + innerH}
          y2={padTop + innerH}
          stroke="var(--text-secondary)"
          strokeWidth="1.2"
        />

        <path d={areaPath} fill="url(#patientAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--chart-brand)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((pt, idx) => (
          <g key={`${pt.label}-${idx}`}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoveredIdx === idx ? 5.5 : 3.6}
              fill="var(--chart-brand)"
              stroke="var(--bg-page)"
              strokeWidth="1.5"
            />
            <circle
              cx={pt.x}
              cy={pt.y}
              r="14"
              fill="transparent"
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onFocus={() => setHoveredIdx(idx)}
            />
            <text
              x={pt.x}
              y={height - 8}
              textAnchor="middle"
              fontSize="9.5"
              fill="var(--text-secondary)"
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>

      {activePoint && (
        <div className="pointer-events-none absolute right-2.5 top-2 rounded-[5px] bg-[#1c2017] px-2 py-[3px] text-[11px] text-white">
          <strong>{activePoint.label}</strong>: {activePoint.jumlah_pasien.toLocaleString('id-ID')} pasien
        </div>
      )}
    </div>
  );
}
