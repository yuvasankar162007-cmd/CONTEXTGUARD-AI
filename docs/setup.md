# ContextGuard AI — Environment & Deployment Setup Guide

## Prerequisites

- **Node.js**: v22.x LTS or v24.x (verified on Node.js v24.21.0; Forge runtime configured for `nodejs22.x`)
- **npm**: v10+ (`npm.cmd` on Windows PowerShell if script execution policy restricts `npm.ps1`)
- **Atlassian Cloud Developer Site**: Jira Cloud site with Forge development enabled, plus Confluence Cloud linked on the same site if importing live Confluence pages.
- **Atlassian API Token & Forge Login**: Required when registering and deploying to Atlassian Cloud.

## 1. Install Dependencies

From the project root (`contextguard-ai`):

```powershell
npm.cmd install
npm.cmd --prefix src/frontend install
```

## 2. Build & Verify Locally

Run TypeScript checks, build the React + Atlaskit Custom UI bundle (`src/frontend/dist`), and execute the automated test suite:

```powershell
npm.cmd run build
npm.cmd test
```

## 3. Register & Validate with Forge CLI

The `@forge/cli` package is included in `devDependencies`.

1. Log in to Atlassian Forge:
   ```powershell
   npx.cmd forge login
   ```
2. Register the app (this updates `app.id` in `manifest.yml` with your real Forge App ID):
   ```powershell
   npx.cmd forge register
   ```
3. Lint the manifest and scopes:
   ```powershell
   npx.cmd forge lint
   ```

## 4. Deploy & Install on Your Atlassian Site

1. Deploy the app to the development environment:
   ```powershell
   npx.cmd forge deploy
   ```
2. Install into **Jira** (required primary product):
   ```powershell
   npx.cmd forge install --product jira
   ```
3. Link/install **Confluence** compatibility on the same site so `read:page:confluence` works for live postmortem imports:
   ```powershell
   npx.cmd forge install --product confluence
   ```
   *(If upgrading permissions later, run `npx.cmd forge deploy` followed by `npx.cmd forge install --upgrade`.)*

## 5. Local Development Tunnel (Optional)

To iterate rapidly with live reload:

```powershell
npx.cmd forge tunnel
```
