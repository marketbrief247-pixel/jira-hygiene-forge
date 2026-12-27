---
title: "Closing Jira Cloud's 180-Day Audit Gap (and Reclaiming Inactive Seats) Without External Data Egress"
published: false
description: "Why native Jira Cloud audit retention falls short for annual SOC 2 / ISO 27001 reviews, and how a read-only Atlassian Forge app captures 400-day permission drift snapshots plus inactive license waste."
tags: ["jira", "atlassian", "devops", "security"]
canonical_url: https://marketbrief247-pixel.github.io/jira-hygiene-forge/
---

Every Jira Cloud admin eventually runs into the same two questions right before an audit or annual budget renewal:

1. **"Who had admin or project-role access 9 months ago?"**
2. **"How many paid Jira seats are sitting idle for 90+ days?"**

Unfortunately, answering both cleanly inside Jira Cloud takes more effort than most teams expect.

## The 180-Day Native Audit Window Problem

Jira Cloud's native audit log retains records for **180 days**. That is fine for last quarter's incident review — not for annual **SOC 2**, **ISO 27001**, or **DORA** evidence requests asking for a full 12-month trail of permission and project-role changes.

If you do not snapshot project roles externally or inside app storage ahead of time, that historical evidence is simply gone when auditors ask for it.

## Quiet License Creep & Orphaned Assets

On the cost side, even a modest **12% inactive seat rate** adds up fast:

- **100-seat team (Jira Standard, `$8.15/user/mo`)**: 12 idle seats = **`$97.80/mo` (`$1,173.60/yr`)**
- **100-seat team (Jira Premium, `$16.00/user/mo`)**: 12 idle seats = **`$192.00/mo` (`$2,304.00/yr`)**

When those accounts are deactivated without cleanup, teams also accumulate **orphaned filters, dashboards, and project leads** pointing to inactive owners.

## Why Building on Atlassian Forge Changes the Security Review

Security teams routinely block third-party license/audit apps that export user directories and project configs to external SaaS servers.

With **Jira License Hygiene & Audit** (built on **Atlassian Forge** — `Runs on Atlassian` eligible), the architecture stays strictly inside your tenant boundary:

- **Read-only scopes only**: `read:jira-user`, `read:jira-work`, and `storage:app` (zero write permissions over users, projects, or permissions).
- **Zero external data egress**: no external servers, no outbound egress URLs, and **no email addresses persisted** in Forge Key-Value Store.
- **400-day rolling snapshots**: a daily scheduled trigger stores point-in-time project role history inside Forge KVS so you always cover a full annual audit cycle with buffer.
- **Actionable exports**: review inactive seats, orphaned filters/dashboards, and HIGH-risk admin permission grants directly in Jira Admin, with CSV/Markdown exports ready for governance tickets.

## Estimate Your Savings & Follow Launch Status

We built an interactive **Jira Cloud Inactive Seat Waste Calculator** and published full architecture, privacy, and terms documentation here:

- [Jira License Hygiene & Audit — Docs & ROI Calculator](https://marketbrief247-pixel.github.io/jira-hygiene-forge/)
- [Source & Test Suite on GitHub (MIT)](https://github.com/marketbrief247-pixel/jira-hygiene-forge)

*(Atlassian Marketplace listing submission is in final review via Atlassian ecosystem support; we will update this post once the direct Marketplace install link is live.)*
