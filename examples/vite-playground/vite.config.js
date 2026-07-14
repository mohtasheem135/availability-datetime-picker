import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    // The package is consumed via a file: link; make sure exactly one React
    // instance is bundled.
    dedupe: ['react', 'react-dom'],
  },
})
