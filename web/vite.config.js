import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const rawBase = process.env.VITE_BASE_PATH || '/'
const base = rawBase.replace(/\/+$/, '') + '/'

export default defineConfig({
  base,
  publicDir: '../assets',
  plugins: [react()],
})
