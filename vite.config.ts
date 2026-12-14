import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}

export default defineConfig({
  base: env.NETLIFY ? '/' : '/Nomade-ai/',
  plugins: [react()],
})
