# Deploying a TMA to GitHub Pages

GitHub Pages hosts static sites directly from a GitHub repository. It provides free HTTPS at `https://username.github.io/repo-name/` — which meets Telegram's HTTPS requirement.

---

## HTTPS Requirement

GitHub Pages always serves over HTTPS, so this is safe for Telegram WebView. Custom domains also get free SSL via Let's Encrypt.

---

## Step 1: Configure Vite for GitHub Pages

GitHub Pages serves your app at a subpath: `https://username.github.io/repo-name/`

You must set the `base` option in `vite.config.ts`:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/repo-name/', // Replace with your actual repository name
});
```

**Important:** If you don't set `base`, assets will fail to load (blank page with 404 errors in console).

For a custom domain (see below), set `base: '/'` instead.

---

## Step 2: Create GitHub Actions Workflow

Create `.github/workflows/deploy.yml`:

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches:
      - main

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 18
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Build
        run: npm run build

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

---

## Step 3: Enable GitHub Pages

1. Go to your repository on GitHub
2. **Settings** → **Pages**
3. Under **Source**, select **GitHub Actions**
4. Save

---

## Step 4: Push and Deploy

```bash
git add -A
git commit -m "feat: add GitHub Pages deployment"
git push origin main
```

Go to **Actions** tab to watch the build. After ~2 minutes, your app is live at:
```
https://username.github.io/repo-name/
```

---

## SPA Routing Fix

GitHub Pages returns 404 for any URL that isn't a real file. For SPAs, create `public/404.html`:

```html
<!DOCTYPE html>
<html>
  <head>
    <script>
      // GitHub Pages SPA redirect hack
      const path = window.location.pathname;
      const base = '/repo-name'; // Match your vite base
      const route = path.slice(base.length) || '/';
      sessionStorage.setItem('redirect', route);
      window.location.href = base + '/';
    </script>
  </head>
</html>
```

And add this to your `index.html` `<head>`:

```html
<script>
  // Restore route after GitHub Pages 404 redirect
  const redirect = sessionStorage.getItem('redirect');
  if (redirect) {
    sessionStorage.removeItem('redirect');
    history.replaceState(null, '', redirect);
  }
</script>
```

**Note:** For TMAs using `MemoryRouter`, you do NOT need this — memory router doesn't change the URL.

---

## Environment Variables with GitHub Actions

Add secrets to your repository:
1. **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
2. Add `VITE_API_URL`, etc.

Reference them in the workflow:

```yaml
- name: Build
  run: npm run build
  env:
    VITE_API_URL: ${{ secrets.VITE_API_URL }}
```

---

## Custom Domain

1. Create `public/CNAME` with your domain:
   ```
   app.mydomain.com
   ```
2. Add DNS record at your registrar:
   ```
   CNAME  app  username.github.io
   ```
3. In GitHub **Settings** → **Pages** → **Custom domain**, enter `app.mydomain.com`
4. Enable **Enforce HTTPS** (available after DNS propagation)

With a custom domain, update `vite.config.ts`:

```ts
export default defineConfig({
  base: '/', // Custom domain — no subpath needed
});
```

---

## Manual Deploy (Without GitHub Actions)

Use the `gh-pages` npm package:

```bash
npm install --save-dev gh-pages
```

```json
{
  "scripts": {
    "deploy": "npm run build && gh-pages -d dist"
  }
}
```

```bash
npm run deploy
```

This pushes the `dist` folder to the `gh-pages` branch automatically.

---

## Checklist

- [ ] `base` set in `vite.config.ts` to `/repo-name/` (or `/` for custom domain)
- [ ] GitHub Actions workflow created at `.github/workflows/deploy.yml`
- [ ] Pages source set to "GitHub Actions" in repo settings
- [ ] BotFather updated with the GitHub Pages URL
- [ ] Tested in Telegram (not just browser) to confirm HTTPS loads correctly

---

## Limitations

- No server-side rendering (static only)
- No server-side environment variables
- Build artifacts limited to 1 GB
- 100 GB/month bandwidth on free plan (more than enough for most TMAs)
