import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectInactiveUsers,
  detectOrphanedAssets,
  buildPermissionSnapshot,
  diffPermissionSnapshots,
  buildHygieneAuditReport,
  formatCsvReport,
  formatMarkdownSummary,
  stripEmailsForStorage,
  isLicenseActive
} from "../src/hygiene.js";

describe("Jira Cloud License Hygiene & Audit Engine", () => {
  const nowMs = Date.parse("2026-12-23T00:00:00Z");

  it("detects inactive licensed seats and computes reclaimable monthly/annual savings", () => {
    const users = [
      { accountId: "u1", displayName: "Active Alice", active: true, accountType: "atlassian" },
      { accountId: "u2", displayName: "Idle Bob", active: true, accountType: "atlassian" },
      { accountId: "u3", displayName: "Ghost Carol", active: true, accountType: "atlassian" },
      { accountId: "u4", displayName: "Deactivated Dave", active: false, accountType: "atlassian" },
      { accountId: "b1", displayName: "Automation App", active: true, accountType: "app" }
    ];
    const lastActivity = {
      u1: "2026-12-20T00:00:00Z", // 3d ago
      u2: "2026-08-01T00:00:00Z"  // 144d ago
      // u3 missing activity
    };

    const res = detectInactiveUsers(users, lastActivity, {
      inactiveDaysThreshold: 90,
      nowMs,
      pricePerSeatUsd: 8.15
    });

    assert.equal(res.activeLicensedCount, 3);
    assert.equal(res.reclaimableCount, 2);
    assert.equal(res.estimatedMonthlyWasteUsd, 16.3);
    assert.equal(res.estimatedAnnualWasteUsd, 195.6);
    assert.deepEqual(
      res.reclaimableUsers.map((u) => u.accountId).sort(),
      ["u2", "u3"]
    );
  });

  it("detects orphaned filters, dashboards, and project leads", () => {
    const orphans = detectOrphanedAssets({
      filters: [
        { id: "1001", name: "Q4 Escalations", owner: { accountId: "u4", displayName: "Deactivated Dave" } },
        { id: "1002", name: "Live Board", owner: { accountId: "u1", displayName: "Active Alice" } }
      ],
      dashboards: [
        { id: "2001", name: "Exec KPIs", owner: { accountId: "u2", displayName: "Idle Bob" } }
      ],
      projects: [
        { key: "OPS", name: "Operations", lead: { accountId: "u4", displayName: "Deactivated Dave" } }
      ],
      deactivatedAccountIds: new Set(["u4"]),
      inactiveAccountIds: new Set(["u2"])
    });

    assert.equal(orphans.totalOrphaned, 3);
    assert.equal(orphans.filters[0].status, "DEACTIVATED_OWNER");
    assert.equal(orphans.dashboards[0].status, "INACTIVE_OWNER");
    assert.equal(orphans.projects[0].status, "DEACTIVATED_OWNER");
  });

  it("diffs permission snapshots, flags admin grants as HIGH risk, and exports CSV/Markdown", () => {
    const snap1 = buildPermissionSnapshot(
      [
        {
          projectKey: "FIN",
          roles: [
            { roleName: "Administrators", actors: [{ id: "u1", displayName: "Alice" }] },
            { roleName: "Developers", actors: [{ id: "u2", displayName: "Bob" }] }
          ]
        }
      ],
      "2026-12-01"
    );

    const snap2 = buildPermissionSnapshot(
      [
        {
          projectKey: "FIN",
          roles: [
            {
              roleName: "Administrators",
              actors: [
                { id: "u1", displayName: "Alice" },
                { id: "u3", displayName: "Carol" }
              ]
            }
          ]
        }
      ],
      "2026-12-23"
    );

    const diff = diffPermissionSnapshots(snap1, snap2);
    assert.equal(diff.addedCount, 1);
    assert.equal(diff.removedCount, 1);
    assert.equal(diff.highRiskCount, 1);
    assert.equal(diff.added[0].changeType, "ADMIN_GRANTED");
    assert.equal(diff.removed[0].changeType, "ACCESS_REVOKED");

    const audit = buildHygieneAuditReport({
      users: [
        { accountId: "u1", displayName: "Alice", active: true, accountType: "atlassian" },
        { accountId: "u2", displayName: "Bob", active: true, accountType: "atlassian" },
        { accountId: "u4", displayName: "Dave", active: false, accountType: "atlassian" }
      ],
      lastActivityByAccountId: { u1: "2026-12-22T00:00:00Z", u2: "2026-06-01T00:00:00Z" },
      filters: [{ id: "1001", name: "Legacy, \"Old\"", owner: { accountId: "u4", displayName: "Dave" } }],
      previousSnapshot: snap1,
      projectsWithRoles: [
        {
          projectKey: "FIN",
          roles: [{ roleName: "Administrators", actors: [{ id: "u1", displayName: "Alice" }, { id: "u3", displayName: "Carol" }] }]
        }
      ],
      options: { capturedDate: "2026-12-23", nowMs, inactiveDaysThreshold: 90, pricePerSeatUsd: 8.15 }
    });

    const csv = formatCsvReport(audit);
    assert.match(csv, /RECLAIMABLE_SEAT,u2,Bob/);
    assert.match(csv, /"Legacy, ""Old"""/);

    const md = formatMarkdownSummary(audit);
    assert.match(md, /Reclaimable Inactive Seats/);
    assert.match(md, /Permission Drift \(2026-12-01 -> 2026-12-23\)/);

    const sanitized = stripEmailsForStorage({
      ...audit,
      licenses: {
        ...audit.licenses,
        reclaimableUsers: [{ accountId: "u2", displayName: "Bob", emailAddress: "bob@example.com", reason: "INACTIVE_205D" }]
      }
    });
    assert.equal("emailAddress" in sanitized.licenses.reclaimableUsers[0], false);
    assert.equal(sanitized.licenses.reclaimableUsers[0].accountId, "u2");
  });

  it("evaluates Forge license state safely and gates unlicensed production calls", async () => {
    assert.equal(isLicenseActive(undefined), true);
    assert.equal(isLicenseActive({}), true);
    assert.equal(isLicenseActive({ license: { isActive: true } }), true);
    assert.equal(isLicenseActive({ license: { isActive: false } }), false);

    const { handler } = await import("../src/index.js");
    const res = await handler({
      context: { license: { isActive: false } },
      payload: { action: "runAudit" }
    });
    assert.equal(res.licensed, false);
    assert.equal(res.licenseStatus, "inactive");
    assert.equal(res.audit, null);
  });
});
