import React, { useState, useEffect } from 'react';
import { BookOpen, FileText, Headphones } from 'lucide-react';
import { Book } from '@/types/book';
import { BookFormatBadge } from './BookFormatBadge';

interface BookCoverImageProps {
  book: Book;
  index?: number;
  aspectRatio?: string;
  className?: string;
  showBadge?: boolean;
}

export const BookCoverImage: React.FC<BookCoverImageProps> = ({
  book,
  index = 0,
  aspectRatio = 'aspect-[4/3]',
  className = '',
  showBadge = true
}) => {
  const [hasError, setHasError] = useState(false);
  const isBlobUrl = Boolean(book.coverUrl && book.coverUrl.startsWith('blob:'));

  useEffect(() => {
    setHasError(false);
  }, [book.coverUrl]);

  const showFallback = !book.coverUrl || hasError || isBlobUrl;

  return (
    <div className={`w-full ${aspectRatio} rounded-lg bg-gradient-to-br from-purple-950/40 to-indigo-950/60 border border-[var(--border-subtle)] flex items-center justify-center group-hover:scale-[1.02] transition-transform overflow-hidden relative ${className}`}>
      {!showFallback ? (
        <img
          src={book.coverUrl}
          alt={book.title}
          loading={index < 3 ? undefined : "lazy"}
          {...(index < 3 ? { fetchPriority: "high" as const } : {})}
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="flex flex-col items-center justify-center text-center p-2 select-none">
          {book.format === 'epub' && <BookOpen className="w-8 h-8 text-emerald-400/80 mb-1" />}
          {book.format === 'pdf' && <FileText className="w-8 h-8 text-rose-400/80 mb-1" />}
          {book.format === 'audio' && <Headphones className="w-8 h-8 text-amber-400/80 mb-1" />}
          {book.format === 'cbz' && <span className="text-2xl text-cyan-400 mb-1">⚡</span>}
          {book.format === 'markdown' && <FileText className="w-8 h-8 text-purple-400/80 mb-1" />}
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)]">
            {book.format}
          </span>
        </div>
      )}

      {/* Format overlay badge in corner */}
      {showBadge && (
        <div className="absolute bottom-1.5 right-1.5">
          <BookFormatBadge format={book.format} size="xs" />
        </div>
      )}
    </div>
  );
};
