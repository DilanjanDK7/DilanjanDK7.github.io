import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.dilanjandk.com',
  base: '/',
  trailingSlash: 'always',
  output: 'static',
  outDir: '../dist',
  // Astro 7 defaults to JSX-style whitespace collapsing, which would remove the spaces between
  // inline elements written on separate lines (links in sentences, icon + label). Keep the
  // whitespace-preserving HTML minifier the site was built with.
  compressHTML: true,
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
