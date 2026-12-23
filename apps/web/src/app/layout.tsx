import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@darkhorse/core";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: `${APP_NAME}: Western trivia`, template: `%s · ${APP_NAME}` },
  description: APP_TAGLINE,
};

export const viewport: Viewport = {
  themeColor: "#4f2683",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <header className="topbar">
            <Link href="/" className="brand">
              Dark <span>Horse</span>
            </Link>
            <nav className="row">
              <Link href="/play" className="pill">
                Daily
              </Link>
              <Link href="/stampede" className="pill">
                Stampede
              </Link>
            </nav>
          </header>
          <main>{children}</main>
          <footer className="footer">
            A student-made fan project about Western University. Not affiliated with or endorsed by
            the university.
          </footer>
        </div>
      </body>
    </html>
  );
}
