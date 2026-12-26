import api, { route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { buildHygieneAuditReport, formatCsvReport, formatMarkdownSummary, stripEmailsForStorage, isLicenseActive } from "./hygiene.js";

export { isLicenseActive };

const MAX_SNAPSHOT_HISTORY = 400; // exceed Jira Cloud native 180-day audit retention
const STORAGE_KEY_LATEST = "hygiene:latest";
const STORAGE_KEY_HISTORY = "hygiene:snapshot-history";

async function fetchPages(forgeApi, buildRoute, itemsKey = "values") {
  const results = [];
  let startAt = 0;
  const maxResults = 50;

  while (startAt < 1000) {
    const res = await forgeApi.asApp().requestJira(buildRoute(startAt, maxResults));
    if (!res.ok) {
      throw new Error(`Jira API request failed with HTTP ${res.status}`);
    }
    const body = await res.json();
    const pageItems = Array.isArray(body) ? body : (body[itemsKey] || []);
    results.push(...pageItems);
    if (Array.isArray(body) || pageItems.length < maxResults || body.isLast) {
      break;
    }
    startAt += pageItems.length;
  }

  return results;
}

/**
 * Execute a read-only Jira Cloud hygiene & permission snapshot using Forge API/storage clients.
 */
export async function executeAuditWithForgeClients({ apiClient = api, storageClient = kvs, routeTag = route, options = {} } = {}) {
  const [users, filters, dashboards, projects] = await Promise.all([
    fetchPages(apiClient, (s, m) => routeTag`/rest/api/3/users/search?startAt=${s}&maxResults=${m}`),
    fetchPages(apiClient, (s, m) => routeTag`/rest/api/3/filter/search?expand=owner&startAt=${s}&maxResults=${m}`),
    fetchPages(apiClient, (s, m) => routeTag`/rest/api/3/dashboard/search?startAt=${s}&maxResults=${m}`),
    fetchPages(apiClient, (s, m) => routeTag`/rest/api/3/project/search?expand=lead&startAt=${s}&maxResults=${m}`)
  ]);

  const projectsWithRoles = [];
  for (const proj of projects.slice(0, 100)) {
    const rolesRes = await apiClient.asApp().requestJira(routeTag`/rest/api/3/project/${proj.key}/role`);
    if (!rolesRes.ok) continue;
    const roleMap = await rolesRes.json();
    const roles = [];
    for (const [roleName, roleUrl] of Object.entries(roleMap)) {
      const roleId = String(roleUrl).split("/").pop();
      const detailRes = await apiClient.asApp().requestJira(routeTag`/rest/api/3/project/${proj.key}/role/${roleId}`);
      if (!detailRes.ok) continue;
      const detail = await detailRes.json();
      roles.push({ roleName, actors: detail.actors || [] });
    }
    projectsWithRoles.push({ projectKey: proj.key, roles });
  }

  const prevAudit = await storageClient.get(STORAGE_KEY_LATEST);
  const audit = buildHygieneAuditReport({
    users,
    filters,
    dashboards,
    projects,
    projectsWithRoles,
    previousSnapshot: prevAudit?.snapshot || null,
    options
  });

  await storageClient.set(STORAGE_KEY_LATEST, stripEmailsForStorage(audit));

  const history = (await storageClient.get(STORAGE_KEY_HISTORY)) || [];
  const nextHistory = [
    ...history.filter((h) => h.capturedDate !== audit.capturedDate),
    {
      capturedDate: audit.capturedDate,
      reclaimableCount: audit.licenses.reclaimableCount,
      estimatedAnnualWasteUsd: audit.licenses.estimatedAnnualWasteUsd,
      totalOrphaned: audit.orphans.totalOrphaned,
      highRiskDrift: audit.permissionDiff?.highRiskCount || 0
    }
  ].slice(-MAX_SNAPSHOT_HISTORY);
  await storageClient.set(STORAGE_KEY_HISTORY, nextHistory);

  return audit;
}

export async function runScheduledAudit() {
  const audit = await executeAuditWithForgeClients();
  return {
    capturedDate: audit.capturedDate,
    reclaimableCount: audit.licenses.reclaimableCount,
    totalOrphaned: audit.orphans.totalOrphaned
  };
}

export async function handler(req) {
  if (!isLicenseActive(req?.context)) {
    return {
      licensed: false,
      licenseStatus: "inactive",
      audit: null,
      history: [],
      message: "Active Atlassian Marketplace license required. Manage or start a trial in Jira Manage Apps."
    };
  }

  const action = req?.call?.functionKey || req?.payload?.action || "getLatest";

  if (action === "runAudit") {
    const audit = await executeAuditWithForgeClients();
    return {
      licensed: true,
      audit,
      csv: formatCsvReport(audit),
      markdown: formatMarkdownSummary(audit)
    };
  }

  const audit = await kvs.get(STORAGE_KEY_LATEST);
  if (!audit) {
    return { licensed: true, audit: null, history: [] };
  }
  const history = (await kvs.get(STORAGE_KEY_HISTORY)) || [];
  return {
    licensed: true,
    audit,
    history,
    csv: formatCsvReport(audit),
    markdown: formatMarkdownSummary(audit)
  };
}
