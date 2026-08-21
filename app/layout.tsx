import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000',
  ),
  title: '镜策 FramePilot · AI 短视频分镜导演',
  description: '把模糊创意转化为可执行、可评测、可剪辑的短视频分镜与 Prompt。',
  openGraph: {
    title: '镜策 FramePilot · AI 短视频分镜导演',
    description: '把模糊创意转化为可执行、可评测、可剪辑的短视频分镜与 Prompt。',
    images: [{ url: '/og.png', width: 1730, height: 909, alt: '镜策 FramePilot AI 短视频分镜导演' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '镜策 FramePilot · AI 短视频分镜导演',
    description: '把模糊创意转化为可执行、可评测、可剪辑的短视频分镜与 Prompt。',
    images: ['/og.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
