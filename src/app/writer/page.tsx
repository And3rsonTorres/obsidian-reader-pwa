import type { Metadata } from 'next';
import { StandaloneWriterApp } from '@/components/writing/StandaloneWriterApp';

export const metadata: Metadata = {
  title: 'Solis ☀ — Sunlit Writing Studio | Lunaris & Solis Day/Night Loop',
  description:
    'Write in the morning, read at night—or read at night, write in the morning. Calm, sunlit local-first writing studio paired with Lunaris.',
  openGraph: {
    type: 'website',
    title: 'Solis ☀ — Clear Writing & Reflection (Paired with Lunaris ☾)',
    description:
      'Focus sprints, Messy Vault citations, Audio Reflections, and zero-knowledge encrypted sync.',
    images: [{ url: '/icons/solis-icon.svg', width: 512, height: 512, alt: 'Solis Writing Studio' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Solis ☀ — Sunlit Writing Studio',
    description: 'Read at night, write in the morning (or reverse). Paired with Lunaris ☾.',
    images: ['/icons/solis-icon.svg'],
  },
};

export default function WriterPage() {
  return <StandaloneWriterApp />;
}
