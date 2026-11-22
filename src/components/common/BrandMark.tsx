'use client';

import React from 'react';

interface LogoProps {
  className?: string;
}

/**
 * Lunaris — Minimalist Celestial Geometry (Dark Moon Crescent + Open Book)
 */
export const LunarisLogo: React.FC<LogoProps> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="lunarisMarkBg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#1e1b4b" />
        <stop offset="100%" stopColor="#0c0c18" />
      </linearGradient>
      <linearGradient id="lunarisMarkMoon" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stopColor="#f8fafc" />
        <stop offset="50%" stopColor="#c4b5fd" />
        <stop offset="100%" stopColor="#7c3aed" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill="url(#lunarisMarkBg)" />
    <rect x="2" y="2" width="60" height="60" rx="14" stroke="#8b5cf6" strokeOpacity="0.35" strokeWidth="1.5" />
    <path
      d="M34 11 C21 11.5 11.5 22 12 35 C12.5 47.5 23 56 36 54.5 C42 53.8 47 51 50.5 46.8 C45.5 48.5 39.8 48 34.8 45.2 C26.8 40.8 23.5 30.8 27.2 22.2 C29 18.2 31.5 14.2 34 11 Z"
      fill="url(#lunarisMarkMoon)"
    />
    <path
      d="M27 40 C31 37.8 35.5 38.2 37.8 40.5 C40 38.2 44.5 37.8 48.5 40 L48.5 30.8 C44.5 28.5 40 29 37.8 31.2 C35.5 29 31 28.5 27 30.8 Z"
      fill="#ffffff"
      fillOpacity="0.96"
    />
    <line x1="37.8" y1="31.2" x2="37.8" y2="40.5" stroke="#6d28d9" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="47" cy="17" r="2.2" fill="#e2e8f0" />
    <circle cx="41" cy="13" r="1.2" fill="#c4b5fd" />
  </svg>
);

/**
 * Solis — Minimalist Celestial Geometry (Radiant Sun Halo + Golden Quill Nib)
 */
export const SolisLogo: React.FC<LogoProps> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="solisMarkBg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fffdf7" />
        <stop offset="55%" stopColor="#fef3c7" />
        <stop offset="100%" stopColor="#fcd34d" />
      </linearGradient>
      <linearGradient id="solisMarkSun" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#d97706" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill="url(#solisMarkBg)" />
    <rect x="2" y="2" width="60" height="60" rx="14" stroke="#d97706" strokeOpacity="0.35" strokeWidth="1.5" />
    <g stroke="#d97706" strokeWidth="2.2" strokeLinecap="round" opacity="0.85">
      <line x1="32" y1="8" x2="32" y2="13" />
      <line x1="32" y1="51" x2="32" y2="56" />
      <line x1="8" y1="32" x2="13" y2="32" />
      <line x1="51" y1="32" x2="56" y2="32" />
      <line x1="15" y1="15" x2="18.5" y2="18.5" />
      <line x1="45.5" y1="45.5" x2="49" y2="49" />
      <line x1="49" y1="15" x2="45.5" y2="18.5" />
      <line x1="18.5" y1="45.5" x2="15" y2="49" />
    </g>
    <circle cx="32" cy="32" r="16.5" fill="url(#solisMarkSun)" />
    <circle cx="32" cy="32" r="13" fill="#fffbeb" fillOpacity="0.9" />
    <path
      d="M41.5 19.5 C35 20.3 29.2 25.3 26 32 L22 43 L32.5 38.8 C39 35.5 42.6 28.8 41.5 19.5 Z"
      fill="#b45309"
    />
    <line x1="22" y1="43" x2="36.5" y2="27.5" stroke="#fef3c7" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="33.5" cy="30.5" r="1.6" fill="#fffbeb" />
  </svg>
);
