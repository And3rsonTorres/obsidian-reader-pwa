import type { Metadata, Viewport } from "next";
import "./globals.css";

const isWriterMode = process.env.NEXT_PUBLIC_APP_MODE === "writer";

export const metadata: Metadata = isWriterMode
  ? {
      title: "Solis — Sunlit Atelier Writer Studio",
      description:
        "Sunlit local-first writing studio with focus sprints, Lunaris quote citations, daily quests, Writing Oracle, 3-pillar stylometric rater, and encrypted Turso sync.",
      manifest: "/writer-manifest.webmanifest",
      appleWebApp: {
        capable: true,
        statusBarStyle: "default",
        title: "Solis"
      }
    }
  : {
      title: "Lunaris — Dark Moon Reader & Obsidian Vault",
      description:
        "Dark Moon multi-format reader for EPUB, PDF, Audiobooks with synced transcripts, Comics, and Obsidian Knowledge Vault linked with Solis Writer.",
      manifest: "/manifest.webmanifest",
      appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "Lunaris"
      }
    };

export const viewport: Viewport = {
  themeColor: isWriterMode ? "#fcfaf4" : "#111119",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  colorScheme: isWriterMode ? "light dark" : "dark light"
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const iconHref = isWriterMode ? "/icons/solis-icon.svg" : "/icons/lunaris-icon.svg";
  const defaultTheme = isWriterMode ? "solis-light" : "lunaris-dark";
  const defaultScheme = isWriterMode ? "light" : "dark";

  return (
    <html lang="en" data-theme={defaultTheme} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var savedScheme = localStorage.getItem("color-scheme");
                var meta = document.querySelector('meta[name="color-scheme"]');
                if (meta) {
                  meta.content = savedScheme || "${defaultScheme}";
                }
                var savedTheme = localStorage.getItem("${isWriterMode ? 'solis-theme' : 'lunaris-theme'}");
                if (savedTheme) {
                  document.documentElement.setAttribute("data-theme", savedTheme);
                }
              } catch (e) {}
            `
          }}
        />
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
