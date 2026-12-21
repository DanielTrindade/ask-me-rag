import { useState } from 'react';
import { t, type Locale } from '@/lib/i18n';

const nodes = {
  link: [82, 96],
  redis: [398, 96],
  api: [240, 175],
  first: [82, 254],
  second: [398, 254],
} as const;

type NodeName = keyof typeof nodes;

function Packet({ from, to, step }: { from: NodeName; to: NodeName; step: number }) {
  const [x, y] = nodes[from];
  const [tx, ty] = nodes[to];
  const angle = Math.atan2(ty - y, tx - x) * 180 / Math.PI;

  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <g className="flow-packet" style={{ animationDelay: `${step - 24}s` }}>
        <path d="M-54 0H0" stroke="url(#flow-trail)" strokeWidth="4" strokeLinecap="round" />
        <circle r="15" fill="url(#flow-glow)" />
        <circle r="3.5" fill="white" />
      </g>
    </g>
  );
}

function Lookup({ shard, start }: { shard: 'first' | 'second'; start: number }) {
  return (
    <>
      <Packet from="link" to="api" step={start} />
      <Packet from="api" to="redis" step={start + 1} />
      <Packet from="redis" to="api" step={start + 2} />
      <Packet from="api" to={shard} step={start + 3} />
      <Packet from={shard} to="api" step={start + 4} />
      <Packet from="api" to="redis" step={start + 5} />
      <Packet from="api" to="link" step={start + 6} />
      <Packet from="link" to="api" step={start + 8} />
      <Packet from="api" to="redis" step={start + 9} />
      <Packet from="redis" to="api" step={start + 10} />
      <Packet from="api" to="link" step={start + 11} />
    </>
  );
}

function Database({ name, label }: { name: 'first' | 'second'; label: string }) {
  return (
    <g transform={`translate(${nodes[name].join(' ')})`}>
      <use href="#flow-base" />
      {[-12, -26, -40].map((y) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <path d="M-27 0v12a27 10 0 0 0 54 0V0" fill="url(#flow-metal)" stroke="#5c92ed" />
          <ellipse rx="27" ry="10" fill="#1d4285" stroke="#9ac8ff" />
          <circle cx="14" cy="13" r="1.7" fill="#c4edff" />
        </g>
      ))}
      <text y="60">{label}</text>
    </g>
  );
}

export function DistributedFlow({ locale }: { locale: Locale }) {
  const [paused, setPaused] = useState(false);

  return (
    <div className="distributed-flow" data-paused={paused}>
      <svg className="flow-map" viewBox="0 0 480 342" role="img" aria-label={t(locale, 'chat.flow')}>
        <defs>
          <pattern id="flow-grid" width="48" height="24" patternUnits="userSpaceOnUse">
            <path d="M0 0 48 24M0 24 48 0" fill="none" stroke="#365a9e" strokeWidth=".7" />
          </pattern>
          <radialGradient id="flow-fade">
            <stop stopColor="white" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="flow-mask">
            <rect width="480" height="342" fill="url(#flow-fade)" />
          </mask>
          <linearGradient id="flow-metal">
            <stop stopColor="#204685" />
            <stop offset=".48" stopColor="#417ee3" />
            <stop offset=".52" stopColor="#183979" />
            <stop offset="1" stopColor="#0d2149" />
          </linearGradient>
          <linearGradient id="flow-trail" gradientUnits="userSpaceOnUse" x1="-54" x2="0">
            <stop stopColor="#245aff" stopOpacity="0" />
            <stop offset="1" stopColor="#91ecff" />
          </linearGradient>
          <radialGradient id="flow-glow">
            <stop stopColor="#61dcff" />
            <stop offset="1" stopColor="#2181ff" stopOpacity="0" />
          </radialGradient>
          <g id="flow-base" strokeLinejoin="round">
            <path d="M-54 0v10L0 37l54-27V0" fill="url(#flow-metal)" stroke="#5487dc" />
            <path d="M-54 0 0 27 54 0 0-27Z" fill="#102655" stroke="#87baff" />
            <path d="M-44 0 0 22 44 0 0-22Z" fill="#193c79" stroke="#3574e8" />
          </g>
        </defs>
        <rect width="480" height="342" fill="url(#flow-grid)" mask="url(#flow-mask)" />
        <path d="M82 96 398 254M398 96 82 254" stroke="#255aaf" strokeWidth="3" />
        <path d="M82 96 398 254M398 96 82 254" stroke="#739de3" strokeDasharray="3 6" />
        <Lookup shard="first" start={0} />
        <Lookup shard="second" start={12} />
        <g transform="translate(82 96)">
          <use href="#flow-base" />
          <g transform="translate(0 -23) skewY(-12)" stroke="#a1ceff" strokeWidth="2">
            <rect x="-32" y="-24" width="64" height="46" rx="6" fill="#163878" />
            <path d="M-32-13h64" />
            <path d="M-25-18h2m4 0h2m4 0h2" strokeWidth="3" />
            <path d="m-14-2 8 7-8 7M-1 12h14" fill="none" stroke="white" strokeWidth="3" />
          </g>
          <text y="60">GET /:code</text>
        </g>
        <g transform="translate(398 96)">
          <use href="#flow-base" />
          {[-10, -23, -36].map((y) => (
            <g key={y} transform={`translate(0 ${y})`}>
              <path d="M-35 0v7L0 24 35 7V0" fill="url(#flow-metal)" stroke="#79abff" />
              <path d="M-35 0 0 17 35 0 0-17Z" fill="#3067cd" stroke="#b0d6ff" />
            </g>
          ))}
          <path d="m-16-36 9-4 9 4-9 4zM4-36l9-4 5 6z" fill="white" />
          <text y="60">Redis</text>
        </g>
        <Database name="first" label="Postgres 01" />
        <Database name="second" label="Postgres 02" />
        <g transform="translate(240 175)">
          <use href="#flow-base" transform="scale(1.26)" />
          <path d="M-53-22V0L0 27 53 0v-22" stroke="#70c5ff" fill="url(#flow-metal)" />
          <path d="M-53-22 0 5 53-22 0-49Z" stroke="#bfe5ff" strokeWidth="2" fill="#245de2" />
          <path d="m-45-22 45 23 45-23" stroke="#81e6ff" fill="none" strokeWidth="2" />
          <text y="-15" className="flow-api">API</text>
        </g>
      </svg>
      <button
        type="button"
        className="flow-control"
        aria-label={t(locale, paused ? 'chat.playFlow' : 'chat.pauseFlow')}
        onClick={() => setPaused(!paused)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d={paused ? 'M4 2v12l10-6z' : 'M3 2h3v12H3zM10 2h3v12h-3z'} />
        </svg>
      </button>
    </div>
  );
}
