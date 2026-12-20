import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const iconHref = isWriterMode ? "/icons/solis-icon.svg" : "/icons/lunaris-icon.svg";
  const defaultTheme = isWriterMode ? "solis-light" : "lunaris-dark";
  const defaultScheme = isWriterMode ? "light" : "dark";
  const themeKey = isWriterMode ? "solis-theme" : "lunaris-theme";

  return (
    <html
      lang="en"
      data-theme={defaultTheme}
      data-default-scheme={defaultScheme}
      data-theme-key={themeKey}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/boot-init.js" nonce={nonce} />
        <link rel="icon" href={iconHref} type="image/svg+xml" />
        <link rel="apple-touch-icon" href={iconHref} />
      </head>
      <body className="antialiased bg-[var(--bg-primary)] text-[var(--text-normal)] h-[100dvh] w-[100dvw] overflow-hidden flex flex-col">
        {children}
      </body>
    </html>
  );
}
