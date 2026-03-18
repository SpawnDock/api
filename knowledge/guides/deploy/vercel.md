# Deploying a TMA to Vercel

Vercel offers zero-config deployment for Vite projects and provides a free `*.vercel.app` domain with automatic HTTPS.

---

## Prerequisites

- Node.js 18+
- A Vercel account (free hobby plan is sufficient)
- Your TMA project built with Vite + React

---

## Method 1: Vercel CLI

### 1. Install Vercel CLI

```bash
npm install -g vercel
```

### 2. Log in

```bash
vercel login
```

### 3. Deploy from project root

```bash
vercel
```

Vercel auto-detects Vite and configures:
- **Build command:** `vite build`
- **Output directory:** `dist`
- **Install command:** `npm install`

Your app deploys to `https://my-tma-<hash>.vercel.app`.

### 4. Deploy to production

```bash
vercel --prod
```

---

## Method 2: GitHub Integration

1. Push your project to GitHub
2. Go to [Vercel Dashboard](https://vercel.com/dashboard) → **Add New Project**
3. Import your GitHub repository
4. Vercel detects Vite automatically — no manual configuration needed
5. Click **Deploy**

Every push to `main` triggers automatic redeployment.

---

## vercel.json Configuration

Create `vercel.json` in your project root for advanced configuration:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "installCommand": "npm ci",
  "framework": "vite",
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "SAMEORIGIN" }
      ]
    }
  ]
}
```

The `rewrites` rule makes SPA routing work — all routes serve `index.html`.

---

## Environment Variables

### Via CLI

```bash
vercel env add VITE_API_URL production
# Prompts for value
```

### Via Dashboard

1. Project → **Settings** → **Environment Variables**
2. Add key/value pairs for **Production**, **Preview**, and/or **Development**

In Vite, all environment variables must be prefixed with `VITE_`:

```ts
// Accessible in your app
const apiUrl = import.meta.env.VITE_API_URL;
const botToken = import.meta.env.VITE_BOT_TOKEN; // Never put real bot tokens here!
```

### Local development with env vars

```bash
vercel env pull .env.local
```

This downloads your Vercel env vars to a local `.env.local` file for `vite dev`.

---

## Monorepo Configuration

If your TMA is part of a monorepo:

```json
{
  "rootDirectory": "apps/tma",
  "buildCommand": "npm run build",
  "outputDirectory": "dist"
}
```

---

## Preview Deployments

Every push to a non-production branch gets a unique preview URL:
```
https://my-tma-git-feature-branch-username.vercel.app
```

Each pull request shows the preview URL as a comment.

---

## Custom Domain

1. Project → **Settings** → **Domains** → **Add**
2. Enter your domain (e.g., `app.example.com`)
3. Add the CNAME record:
   ```
   CNAME  app  cname.vercel-dns.com
   ```
4. SSL is provisioned automatically

---

## Deploy Script in package.json

```json
{
  "scripts": {
    "build": "vite build",
    "deploy": "vercel --prod",
    "deploy:preview": "vercel"
  }
}
```

---

## Checking Deploy Status

```bash
vercel ls           # List recent deployments
vercel inspect      # Inspect current deployment
vercel logs         # View deployment logs
```

---

## Post-Deploy Checklist

- [ ] Update Mini App URL in BotFather to your Vercel URL
- [ ] Update `tonconnect-manifest.json` `url` field to match deployed origin
- [ ] Verify HTTPS works (it always does on Vercel)
- [ ] Test the app inside Telegram (not just in browser)

---

## Troubleshooting

| Issue | Fix |
|---|---|
| 404 on page reload | Add `"rewrites": [{"source":"/(.*)", "destination":"/index.html"}]` to `vercel.json` |
| Build fails | Check Node version in Settings → General → Node.js Version (set to 18.x) |
| Env var not found | Ensure variable is prefixed with `VITE_` and redeployed after adding |
| Function timeout | Vercel Hobby plan has 10s timeout; for APIs use Edge Functions |
