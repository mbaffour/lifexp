import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: '/lifexp/',
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // A few files that rarely change, instead of dozens of tiny ones.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/, priority: 3 },
            { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/, priority: 2 },
            { name: 'data', test: /node_modules[\\/](dexie|dexie-react-hooks|date-fns)[\\/]/, priority: 2 },
          ],
        },
      },
    },
  },
})
