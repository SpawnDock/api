# Deploying a TMA to Cloudflare Pages

Cloudflare Pages is the recommended deployment target for TMAs — it provides free HTTPS, fast global CDN, and a permanent `*.pages.dev` subdomain.

---

## Prerequisites

- Node.js 18+
- A Cloudflare account (free tier is sufficient)
- Your TMA project built with Vite

---

## Method 1: GitHub Integration (Recommended)

### 1. Push your project to GitHub

```bash
git init
git add -A
git commit -m "initial commit"
git remote add origin https://github.com/yourusername/my-tma.git
git push -u origin main
```

### 2. Connect to Cloudflare Pages

1. Go to [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages**
2. Click **Create application** → **Pages** → **Connect to Git**
3. Authorize Cloudflare to access your GitHub
4. Select your repository
5. Configure the build:
   - **Framework preset:** Vite
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `/` (or your subdirectory if monorepo)
6. Click **Save and Deploy**

Your app will be live at `https://my-tma-<hash>.pages.dev` within ~1 minute.

---

## Method 2: Wrangler CLI (Manual Deploy)

### 1. Install Wrangler

```bash
npm install -g wrangler
```

### 2. Log in to Cloudflare

```bash
wrangler login
```

This opens a browser auth page. After authenticating, Wrangler stores credentials locally.

### 3. Build your project

```bash
npm run build
```

### 4. Deploy

```bash
wrangler pages deploy dist --project-name my-tma
```

First deploy creates the project automatically. Subsequent deploys update it.

---

## Build Configuration

### vite.config.ts

For Cloudflare Pages, no special Vite configuration is needed — the default works:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
  },
});
```

### Environment Variables

In the Cloudflare Pages dashboard:
1. Go to your project → **Settings** → **Environment variables**
2. Add variables for **Production** and/or **Preview**

In Vite, access them with `import.meta.env.VITE_MY_VAR` (must be prefixed with `VITE_`).

```ts
const apiUrl = import.meta.env.VITE_API_URL;
```

---

## SPA Routing Fix

If you use `BrowserRouter` (not recommended for TMAs) or want to support direct URL access, create `public/_redirects`:

```
/*    /index.html   200
```

This makes Cloudflare Pages serve `index.html` for all routes.

---

## Custom Domain Setup

1. In the Pages project → **Custom domains** → **Set up a custom domain**
2. Enter your domain (e.g., `app.mydomain.com`)
3. Add the CNAME record to your DNS:
   ```
   CNAME  app  my-tma.pages.dev
   ```
4. Cloudflare automatically provisions an SSL certificate

Update your `tonconnect-manifest.json` to use the custom domain URL after setup.

---

## Preview Deployments

Every push to a non-main branch automatically creates a preview URL:
```
https://<branch-name>.<project>.pages.dev
```

Useful for testing before merging to main.

---

## Automatic Deploys

After connecting GitHub, every push to `main` triggers a new deployment automatically. No manual steps needed.

---

## Checking Deploy Status

```bash
wrangler pages deployment list --project-name my-tma
```

---

## Deploy Script in package.json

```json
{
  "scripts": {
    "build": "vite build",
    "deploy": "npm run build && wrangler pages deploy dist --project-name my-tma",
    "deploy:preview": "npm run build && wrangler pages deploy dist --project-name my-tma --branch preview"
  }
}
```

---

## Post-Deploy: Update BotFather

After your first deploy, update the Mini App URL in BotFather:

1. `/myapps` → select your app → **Edit Web App URL**
2. Enter: `https://my-tma.pages.dev` (or your custom domain)

---

## Troubleshooting

| Issue | Fix |
|---|---|
| Build fails — "node version" | Set Node version: **Settings** → **Environment variables** → `NODE_VERSION=18` |
| 404 on page refresh | Add `public/_redirects` with `/* /index.html 200` |
| App loads blank | Check browser console for errors; ensure `dist/index.html` exists |
| Manifest not found (TON Connect) | Deploy first, then set manifest URL to the deployed origin |
