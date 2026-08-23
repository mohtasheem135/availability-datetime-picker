import { Pickers } from './pickers'

export default function Page() {
  return (
    <main className='mx-auto max-w-2xl p-8'>
      <h1 className='mb-2 text-2xl font-bold'>Tailwind cascade gate</h1>
      <p className='mb-6 text-sm text-gray-600'>
        This app uses Tailwind v4 with its own <code>@layer</code> statement and
        imports the package stylesheet <strong>before</strong> its own CSS — the
        configuration that rendered selections invisible in 1.0.0. Open the
        picker: the selected days must have a solid blue fill, and the days
        between them a pale range band.
      </p>
      {/* This button shares Tailwind's preflight with the picker's own
          buttons. If the package ever re-layers its utilities, the picker's
          fills go transparent while this one keeps its own. */}
      <button className='mb-6 rounded bg-green-600 px-3 py-1.5 text-white'>
        A consumer button (Tailwind-styled)
      </button>
      {/* Uses the package's design tokens in THIS app's markup, via the
          optional `availability-datetime-picker/tailwind.css` entry. These are
          the consumer's own compiled utilities — unprefixed, from their own
          Tailwind build — which is only possible because that entry ships the
          @theme block and no prefix. */}
      <p className='mb-6 rounded-bdp-md bg-bdp-primary-pale px-3 py-2 text-sm text-bdp-foreground'>
        Styled with the picker&apos;s own tokens from the consumer&apos;s
        Tailwind build.
      </p>
      <Pickers />
    </main>
  )
}
