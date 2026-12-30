import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata = { title: "PaperTrail" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <span className="brand">PaperTrail</span>
          <Link href="/">Orders (ops)</Link>
          <Link href="/focus">Today&apos;s focus</Link>
          <Link href="/track">Customer status</Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}