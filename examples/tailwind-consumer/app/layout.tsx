/*
 * ORDER-SENSITIVE — do not reorder these two imports.
 *
 * The package stylesheet is imported BEFORE the app's own CSS on purpose: it
 * is the order that broke 1.0.0. A consumer cannot be expected to know that
 * their import order decides whether a dependency renders, so the package must
 * be correct either way. This example is what proves it stays that way.
 */
import 'availability-datetime-picker/styles.css'
import './globals.css'

export const metadata = {
  title: 'datetime-picker — Tailwind cascade gate',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang='en'>
      <body>{children}</body>
    </html>
  )
}
