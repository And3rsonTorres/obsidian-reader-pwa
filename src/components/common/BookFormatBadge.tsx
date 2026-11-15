import React from 'react';
import { BookFormat } from '@/types/book';

interface BookFormatBadgeProps {
  format: BookFormat;
  className?: string;
  size?: 'xs' | 'sm';
}

const FORMAT_STYLES: Record<BookFormat, { label: string; bg: string; text: string; border: string }> = {
  epub: { label: 'EPUB', bg: 'bg-emerald-950/70', text: 'text-emerald-300', border: 'border-emerald-800/40' },
  pdf: { label: 'PDF', bg: 'bg-rose-950/70', text: 'text-rose-300', border: 'border-rose-800/40' },
  audio: { label: 'AUDIO', bg: 'bg-amber-950/70', text: 'text-amber-300', border: 'border-amber-800/40' },
  cbz: { label: 'COMIC', bg: 'bg-cyan-950/70', text: 'text-cyan-300', border: 'border-cyan-800/40' },
  cbr: { label: 'COMIC', bg: 'bg-cyan-950/70', text: 'text-cyan-300', border: 'border-cyan-800/40' },
  markdown: { label: 'NOTE', bg: 'bg-purple-950/70', text: 'text-purple-300', border: 'border-purple-800/40' },
  txt: { label: 'TXT', bg: 'bg-zinc-900', text: 'text-zinc-300', border: 'border-zinc-700/40' },
  fb2: { label: 'FB2', bg: 'bg-indigo-950/70', text: 'text-indigo-300', border: 'border-indigo-800/40' }
};

export const BookFormatBadge: React.FC<BookFormatBadgeProps> = ({ format, className = '', size = 'xs' }) => {
  const conf = FORMAT_STYLES[format] || { 
    label: (format || '').toUpperCase(), 
    bg: 'bg-zinc-800', 
    text: 'text-zinc-300', 
    border: 'border-zinc-700' 
  };
  const pad = size === 'xs' ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]';

  return (
    <span className={`uppercase font-mono font-bold rounded border ${conf.bg} ${conf.text} ${conf.border} ${pad} ${className}`}>
      {conf.label}
    </span>
  );
};
