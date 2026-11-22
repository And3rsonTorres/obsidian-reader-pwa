import type { Metadata, Viewport } from "next";
import "./globals.css";

const isWriterMode = process.env.NEXT_PUBLIC_APP_MODE === "writer";

export const metadata: Metadata = isWriterMode
  ? {
      title: "Atelier Writer Studio — Obsidian Companion PWA",
      description:
        "Gamified local-first writing coach with daily vault-linked quests, Writing Oracle, 3-pillar stylometric rater, RPG mastery levels, and encrypted Turso sync linked to Obsidian Reader.",
      manifest: "/writer-manifest.webmanifest",
      appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "AtelierWriter"
      }
    }
  : {
      title: "Obsidian Reader - Multi-Format PWA & Knowledge Vault",
      description:
        "Advanced reader for PDF, EPUB, Audiobooks with synced transcripts, Comics, and Obsidian Markdown PKM vault.",
      manifest: "/manifest.webmanifest",
      appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "ObsidianReader"
      }
    };

export const viewport: Viewport = {
  themeColor: isWriterMode ? "#d97706" : "#16161a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  colorScheme: "dark light"
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const iconHref = isWriterMode ? "/icons/writer-icon.svg" : "/icons/icon-192.svg";

  return (
    <html lang="en" data-theme="obsidian-dark">
      <head>
        <meta name="color-scheme" content="light dark" />
        <link rel="icon" href={iconHref} type="image/svg+xml" />
        <link rel="apple-touch-icon" href={iconHref} />
      </head>
      <body className="antialiased bg-[var(--bg-primary)] text-[var(--text-normal)] h-[100dvh] w-[100dvw] overflow-hidden flex flex-col">
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('/sw.js').catch(err => {
                    console.log('SW registration skipped:', err);
                  });
                });
              }
            `
          }}
        />
      </body>
    </html>
  );
}
