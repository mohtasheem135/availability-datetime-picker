import 'availability-datetime-picker/styles.css'

export const metadata = {
  title: 'datetime-picker — Next SSR smoke test',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang='en'>
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif' }}>
        {children}
      </body>
    </html>
  )
}
