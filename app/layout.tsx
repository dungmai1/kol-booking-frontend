import type { Metadata } from 'next'
import { Analytics } from '@vercel/analytics/next'
import { AuthProvider } from '@/contexts/AuthContext'
import { NotificationsProvider } from '@/contexts/NotificationsContext'
import { EmailVerificationGate } from '@/components/email-verification-gate'
import { AccountStatusGate } from '@/components/account-status-gate'
import { AsterUIProvider } from '@/components/aster-ui-provider'
import { RouteProgress } from '@/components/route-progress'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './globals.css'

export const metadata: Metadata = {
  title: 'KOL Hub — Tìm và đặt KOL cho thương hiệu',
  description: 'Khám phá và đặt KOL/Influencer phù hợp cho chiến dịch của thương hiệu bạn.',
  generator: 'v0.app',
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', media: '(prefers-color-scheme: light)' },
      { url: '/icon-dark-32x32.png', media: '(prefers-color-scheme: dark)' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-icon.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body
        className="font-sans antialiased"
        style={{ fontFamily: 'var(--font-inter), -apple-system, system-ui, sans-serif' }}
        suppressHydrationWarning
      >
        <AsterUIProvider>
          <RouteProgress />
          <AuthProvider>
            <NotificationsProvider>
              <AccountStatusGate>
                <EmailVerificationGate>{children}</EmailVerificationGate>
              </AccountStatusGate>
            </NotificationsProvider>
          </AuthProvider>
        </AsterUIProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
