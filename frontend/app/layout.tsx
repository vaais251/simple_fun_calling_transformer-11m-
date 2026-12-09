import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/hooks/useAuth";
import { Navbar } from "@/components/Navbar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FinAgent Studio — From-Scratch Mini-Transformer Tool-Calling Platform",
  description:
    "Full-stack AI engineering platform showcasing a from-scratch 11.49M PyTorch tool-calling Transformer, 5-stage ML pipeline, and live interpretability.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <AuthProvider>
          <div className="flex min-h-screen flex-col">
            <Navbar />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{children}</main>
            <footer className="border-t border-slate-900 bg-slate-950/70 py-6 text-center text-xs text-slate-500">
              <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
                <span>
                  FinAgent Studio · Built by <strong className="text-slate-300">Shahid Hussain</strong>{" "}
                  (Reg #241389, BSAI, Air University Islamabad)
                </span>
                <span>PyTorch From-Scratch Transformer · FastAPI · MongoDB · Next.js App Router</span>
              </div>
            </footer>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
