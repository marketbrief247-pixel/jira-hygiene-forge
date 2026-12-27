# Jira Cloud License Hygiene & Audit Snapshots (Atlassian Forge)

Lightweight **Atlassian Forge** app built for Jira Cloud admins who need:
1. **License Waste Detection** — Surface inactive licensed users (`>= 90d`) and calculate exact monthly/annual reclaimable seat spend.
2. **Orphaned Asset Cleanup** — Find filters, dashboards, and project leads owned by deactivated or inactive users.
3. **400-Day Permission Drift Snapshots** — Keep point-in-time project role history beyond Jira Cloud's 180-day native audit log window for SOC 2 / ISO 27001 / DORA evidence.

**Live Documentation & ROI Calculator**: https://marketbrief247-pixel.github.io/jira-hygiene-forge/

## Why Forge?
- **Runs on Atlassian infrastructure** — zero customer data leaves your Jira Cloud tenant.
- **Strictly read-only scopes** (`read:jira-user`, `read:jira-work`, `storage:app` — deployed `v3.1.0` on Atlassian Forge, `Runs on Atlassian` eligible).
- **0% Atlassian Marketplace revenue share** up to `$1M` lifetime earnings, with built-in corporate card billing.

## Local Test

```powershell
npm test
```

## Deploy (After Atlassian Developer Registration — $0)

```powershell
npm install -g @forge/cli
forge login
forge register
forge deploy
forge install
```

## Proposed Marketplace Pricing
- **30-day free trial**, then Atlassian built-in corporate billing (`$19/mo` flat starter or `~$0.75/user/mo` tiered for larger tenants).

## License
MIT
