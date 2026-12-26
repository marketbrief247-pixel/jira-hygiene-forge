const DEFAULT_PRICE_PER_SEAT_MONTHLY_USD = 8.15;
const DEFAULT_INACTIVE_DAYS = 90;

function toEpochMs(isoOrMs) {
  if (typeof isoOrMs === "number" && Number.isFinite(isoOrMs)) return isoOrMs;
  if (!isoOrMs) return null;
  const parsed = Date.parse(String(isoOrMs));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Identify active licensed Jira users who have been inactive beyond inactiveDaysThreshold
 * and estimate reclaimable monthly/annual license spend.
 */
export function detectInactiveUsers(
  users = [],
  lastActivityByAccountId = {},
  {
    inactiveDaysThreshold = DEFAULT_INACTIVE_DAYS,
    nowMs = Date.now(),
    pricePerSeatUsd = DEFAULT_PRICE_PER_SEAT_MONTHLY_USD
  } = {}
) {
  const reclaimable = [];
  let activeLicensedCount = 0;

  for (const user of users) {
    if (!user || user.active === false) continue;
    if (user.accountType && user.accountType !== "atlassian") continue;
    activeLicensedCount += 1;

    const accountId = String(user.accountId || "");
    const lastMs = toEpochMs(lastActivityByAccountId[accountId] ?? user.lastActiveAt ?? null);
    const daysIdle = lastMs === null ? null : Math.max(0, Math.floor((nowMs - lastMs) / 86400000));

    if (daysIdle === null || daysIdle >= inactiveDaysThreshold) {
      reclaimable.push({
        accountId,
        displayName: String(user.displayName || accountId),
        emailAddress: user.emailAddress || null,
        lastActiveAt: lastMs === null ? null : new Date(lastMs).toISOString().slice(0, 10),
        daysIdle,
        reason: lastMs === null ? "NO_RECORDED_ACTIVITY" : `INACTIVE_${daysIdle}D`
      });
    }
  }

  const estimatedMonthlyWasteUsd = Number((reclaimable.length * pricePerSeatUsd).toFixed(2));
  const estimatedAnnualWasteUsd = Number((estimatedMonthlyWasteUsd * 12).toFixed(2));

  reclaimable.sort((a, b) => (b.daysIdle ?? 999999) - (a.daysIdle ?? 999999));

  return {
    activeLicensedCount,
    inactiveDaysThreshold,
    pricePerSeatUsd,
    reclaimableCount: reclaimable.length,
    estimatedMonthlyWasteUsd,
    estimatedAnnualWasteUsd,
    reclaimableUsers: reclaimable
  };
}

/**
 * Find filters, dashboards, and projects whose owners/leads are deactivated or inactive.
 */
export function detectOrphanedAssets({
  filters = [],
  dashboards = [],
  projects = [],
  deactivatedAccountIds = new Set(),
  inactiveAccountIds = new Set()
} = {}) {
  const deactivatedSet = deactivatedAccountIds instanceof Set ? deactivatedAccountIds : new Set(deactivatedAccountIds);
  const inactiveSet = inactiveAccountIds instanceof Set ? inactiveAccountIds : new Set(inactiveAccountIds);

  const classifyOwner = (accountId) => {
    if (!accountId) return "MISSING_OWNER";
    if (deactivatedSet.has(accountId)) return "DEACTIVATED_OWNER";
    if (inactiveSet.has(accountId)) return "INACTIVE_OWNER";
    return null;
  };

  const orphanedFilters = [];
  for (const f of filters) {
    const ownerId = f?.owner?.accountId || "";
    const status = classifyOwner(ownerId);
    if (status) {
      orphanedFilters.push({
        id: String(f.id || ""),
        name: String(f.name || "Untitled Filter"),
        ownerAccountId: ownerId,
        ownerDisplayName: String(f?.owner?.displayName || "Unknown"),
        status
      });
    }
  }

  const orphanedDashboards = [];
  for (const d of dashboards) {
    const ownerId = d?.owner?.accountId || "";
    const status = classifyOwner(ownerId);
    if (status) {
      orphanedDashboards.push({
        id: String(d.id || ""),
        name: String(d.name || "Untitled Dashboard"),
        ownerAccountId: ownerId,
        ownerDisplayName: String(d?.owner?.displayName || "Unknown"),
        status
      });
    }
  }

  const orphanedProjects = [];
  for (const p of projects) {
    const leadId = p?.lead?.accountId || "";
    const status = classifyOwner(leadId);
    if (status) {
      orphanedProjects.push({
        key: String(p.key || ""),
        name: String(p.name || p.key || "Unnamed Project"),
        leadAccountId: leadId,
        leadDisplayName: String(p?.lead?.displayName || "Unknown"),
        status
      });
    }
  }

  return {
    totalOrphaned: orphanedFilters.length + orphanedDashboards.length + orphanedProjects.length,
    filters: orphanedFilters,
    dashboards: orphanedDashboards,
    projects: orphanedProjects
  };
}

/**
 * Build a deterministic point-in-time permission snapshot for SOC 2 / ISO 27001 / DORA evidence.
 */
export function buildPermissionSnapshot(projectsWithRoles = [], capturedDate = new Date().toISOString().slice(0, 10)) {
  const entries = {};

  for (const proj of projectsWithRoles) {
    const projectKey = String(proj.projectKey || "");
    const roles = Array.isArray(proj.roles) ? proj.roles : [];
    for (const role of roles) {
      const roleName = String(role.roleName || "");
      const actors = Array.isArray(role.actors) ? role.actors : [];
      for (const actor of actors) {
        const actorKey = String(actor.id || actor.accountId || actor.name || "");
        if (!projectKey || !roleName || !actorKey) continue;
        const compositeKey = `${projectKey}::${roleName}::${actorKey}`;
        entries[compositeKey] = {
          projectKey,
          roleName,
          actorType: String(actor.type || "user"),
          actorId: actorKey,
          displayName: String(actor.displayName || actor.name || actorKey)
        };
      }
    }
  }

  return {
    capturedDate,
    entryCount: Object.keys(entries).length,
    entries
  };
}

/**
 * Compare two permission snapshots to flag grants, revocations, and admin escalations.
 */
export function diffPermissionSnapshots(prevSnapshot, nextSnapshot) {
  const prevEntries = prevSnapshot?.entries || {};
  const nextEntries = nextSnapshot?.entries || {};
  const added = [];
  const removed = [];

  const isAdminRole = (roleName) => /admin/i.test(String(roleName || ""));

  for (const [key, entry] of Object.entries(nextEntries)) {
    if (!(key in prevEntries)) {
      added.push({
        changeType: isAdminRole(entry.roleName) ? "ADMIN_GRANTED" : "ACCESS_GRANTED",
        severity: isAdminRole(entry.roleName) ? "HIGH" : "INFO",
        ...entry
      });
    }
  }

  for (const [key, entry] of Object.entries(prevEntries)) {
    if (!(key in nextEntries)) {
      removed.push({
        changeType: isAdminRole(entry.roleName) ? "ADMIN_REVOKED" : "ACCESS_REVOKED",
        severity: isAdminRole(entry.roleName) ? "MEDIUM" : "INFO",
        ...entry
      });
    }
  }

  return {
    prevDate: prevSnapshot?.capturedDate || null,
    nextDate: nextSnapshot?.capturedDate || null,
    addedCount: added.length,
    removedCount: removed.length,
    highRiskCount: added.filter((a) => a.severity === "HIGH").length,
    added,
    removed
  };
}

/**
 * Run a full Jira Cloud Hygiene & Audit report from pre-fetched API payloads.
 */
export function buildHygieneAuditReport({
  users = [],
  lastActivityByAccountId = {},
  filters = [],
  dashboards = [],
  projects = [],
  projectsWithRoles = [],
  previousSnapshot = null,
  options = {}
} = {}) {
  const capturedDate = options.capturedDate || new Date().toISOString().slice(0, 10);
  const licenses = detectInactiveUsers(users, lastActivityByAccountId, options);

  const deactivatedAccountIds = new Set(
    users.filter((u) => u && u.active === false && u.accountId).map((u) => String(u.accountId))
  );
  const inactiveAccountIds = new Set(licenses.reclaimableUsers.map((u) => u.accountId));

  const orphans = detectOrphanedAssets({
    filters,
    dashboards,
    projects,
    deactivatedAccountIds,
    inactiveAccountIds
  });

  const snapshot = buildPermissionSnapshot(projectsWithRoles, capturedDate);
  const permissionDiff = previousSnapshot ? diffPermissionSnapshots(previousSnapshot, snapshot) : null;

  return {
    capturedDate,
    licenses,
    orphans,
    snapshot,
    permissionDiff
  };
}

function csvCell(val) {
  const text = String(val ?? "");
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Export reclaimable seats and orphaned assets as a clean CSV report.
 */
export function formatCsvReport(audit) {
  const rows = [
    ["category", "resource_id", "name", "owner_or_user", "status_or_reason", "est_monthly_usd"].map(csvCell).join(",")
  ];

  for (const u of audit?.licenses?.reclaimableUsers || []) {
    rows.push(
      ["RECLAIMABLE_SEAT", u.accountId, u.displayName, u.emailAddress || "", u.reason, audit.licenses.pricePerSeatUsd]
        .map(csvCell)
        .join(",")
    );
  }
  for (const f of audit?.orphans?.filters || []) {
    rows.push(["ORPHAN_FILTER", f.id, f.name, f.ownerDisplayName, f.status, 0].map(csvCell).join(","));
  }
  for (const d of audit?.orphans?.dashboards || []) {
    rows.push(["ORPHAN_DASHBOARD", d.id, d.name, d.ownerDisplayName, d.status, 0].map(csvCell).join(","));
  }
  for (const p of audit?.orphans?.projects || []) {
    rows.push(["ORPHAN_PROJECT_LEAD", p.key, p.name, p.leadDisplayName, p.status, 0].map(csvCell).join(","));
  }

  return rows.join("\n") + "\n";
}

/**
 * Format an executive Markdown summary for SOC 2 / management review.
 */
export function formatMarkdownSummary(audit) {
  const l = audit.licenses;
  const o = audit.orphans;
  const lines = [
    `# Jira Cloud License Hygiene & Audit Report (${audit.capturedDate})`,
    "",
    `- **Active Licensed Users**: ${l.activeLicensedCount}`,
    `- **Reclaimable Inactive Seats (>= ${l.inactiveDaysThreshold}d)**: **${l.reclaimableCount}** (~$${l.estimatedMonthlyWasteUsd.toFixed(2)}/mo · **~$${l.estimatedAnnualWasteUsd.toFixed(2)}/yr** @ $${l.pricePerSeatUsd}/seat)`,
    `- **Orphaned Assets**: **${o.totalOrphaned}** (${o.filters.length} filters, ${o.dashboards.length} dashboards, ${o.projects.length} project leads)`,
    `- **Permission Entries Snapshotted**: ${audit.snapshot.entryCount}`
  ];

  if (audit.permissionDiff) {
    lines.push(
      `- **Permission Drift (${audit.permissionDiff.prevDate} -> ${audit.permissionDiff.nextDate})**: +${audit.permissionDiff.addedCount} granted (${audit.permissionDiff.highRiskCount} HIGH risk admin), -${audit.permissionDiff.removedCount} revoked`
    );
  }

  return lines.join("\n") + "\n";
}

/**
 * Strip email addresses before persisting an audit report to Forge KVS (data minimization).
 */
export function stripEmailsForStorage(audit) {
  if (!audit) return null;
  const users = Array.isArray(audit?.licenses?.reclaimableUsers)
    ? audit.licenses.reclaimableUsers.map(({ emailAddress: _omitted, ...rest }) => rest)
    : [];
  return {
    ...audit,
    licenses: {
      ...audit.licenses,
      reclaimableUsers: users
    }
  };
}

/**
 * Determine whether the current Forge execution context has an active license.
 * Returns false ONLY when Forge explicitly reports license.isActive === false,
 * so dev/staging installs (license undefined) and active trials/subscriptions remain accessible.
 */
export function isLicenseActive(context) {
  if (context?.license && context.license.isActive === false) {
    return false;
  }
  return true;
}
