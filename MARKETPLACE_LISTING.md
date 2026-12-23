# Atlassian Marketplace Submission Sheet (`Jira License Hygiene & Audit`)

All copy-paste fields prepared for `https://marketplace.atlassian.com/manage/vendors`.

## 1. Vendor / Partner Profile
- **Vendor / Company Name**: `MarketBrief Dev`
- **Support Email**: `marketbrief247@gmail.com`
- **Website URL** (after creating `marketbrief247-pixel/jira-hygiene-forge` GitHub Pages): `https://marketbrief247-pixel.github.io/jira-hygiene-forge/`
- **Privacy Policy URL**: `https://marketbrief247-pixel.github.io/jira-hygiene-forge/privacy.html`
- **Terms of Service URL**: `https://marketbrief247-pixel.github.io/jira-hygiene-forge/terms.html`
- **Support URL**: `https://marketbrief247-pixel.github.io/jira-hygiene-forge/support.html`

## 2. App Listing Copy
- **App Name**: `Jira License Hygiene & Audit`
- **Forge App ID**: `ari:cloud:ecosystem::app/bdd62507-f612-45ab-9e16-b11b894d26b7`
- **Category**: `Admin tools` (secondary: `Compliance & security`)
- **Tagline**: `Reclaim inactive Jira seats, clean up orphaned filters/dashboards, and retain 400-day permission drift snapshots — 100% on Forge.`
- **Personal Data Declaration**: `Yes` (stores `accountId` references in Forge KVS snapshots >24h; **zero email addresses** persisted and **zero external egress**).
- **Runs on Atlassian Eligible**: `Yes` (0% revenue share up to `$1M` lifetime).
- **Pricing**: Paid via Atlassian (30-day free trial -> `$19/mo` flat or tiered per user).

## 3. Enabling Paid Licensing in `manifest.yml` (Once Vendor Account Is Ready)
Add under `app:` in `manifest.yml`, then run `forge deploy -e production`:

```yaml
app:
  licensing:
    enabled: true
  runtime:
    name: nodejs22.x
  id: ari:cloud:ecosystem::app/bdd62507-f612-45ab-9e16-b11b894d26b7
```
