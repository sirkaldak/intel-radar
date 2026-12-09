import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Intel Radar · 独立情报中枢",
  description: "汇集政策、贸易、产业、投资、科技与论文的一手信号，追踪自己的关键词与商业观察。",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
  themeColor: "#101311",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
