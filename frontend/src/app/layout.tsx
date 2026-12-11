import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autonomous Data Analyst (ADA) | Enterprise Intelligence Engine",
  description:
    "Multi-agent enterprise data analysis with AST security guard, sandboxed execution, interactive Plotly visualizations, and mathematical provenance.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#060913] dark:text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-700 dark:selection:text-cyan-200 transition-colors">
        {children}
      </body>
    </html>
  );
}
