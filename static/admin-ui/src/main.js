import { invoke } from "@forge/bridge";

const el = (id) => document.getElementById(id);

let latestCsv = "";

function setLicenseBanner(visible, message = "") {
  const banner = el("licenseBanner");
  if (!banner) return;
  banner.style.display = visible ? "block" : "none";
  if (message) {
    banner.textContent = message;
  }
}

function renderAuditResult(res) {
  const out = el("output");
  const btnRun = el("btnRun");
  const btnCsv = el("btnCsv");

  if (!res || res.licensed === false) {
    setLicenseBanner(
      true,
      res?.message || "Active Atlassian Marketplace license required. Manage or start a trial in Jira Manage Apps."
    );
    el("kpiSeats").textContent = "—";
    el("kpiSavings").textContent = "—";
    el("kpiOrphans").textContent = "—";
    el("kpiDrift").textContent = "—";
    latestCsv = "";
    if (btnRun) btnRun.disabled = true;
    if (btnCsv) btnCsv.disabled = true;
    if (out) {
      out.textContent = "License inactive. Existing snapshots remain safely retained in Forge storage.";
    }
    return;
  }

  setLicenseBanner(false);
  if (btnRun) btnRun.disabled = false;
  if (btnCsv) btnCsv.disabled = false;

  const audit = res.audit;
  latestCsv = res.csv || "";

  if (!audit) {
    el("kpiSeats").textContent = "0";
    el("kpiSavings").textContent = "$0";
    el("kpiOrphans").textContent = "0";
    el("kpiDrift").textContent = "0";
    if (out) {
      out.textContent = "No audit snapshot yet — click Run Audit Now to capture your first Jira hygiene baseline.";
    }
    return;
  }

  el("kpiSeats").textContent = String(audit.licenses?.reclaimableCount ?? 0);
  el("kpiSavings").textContent = `$${Number(audit.licenses?.estimatedAnnualWasteUsd ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  el("kpiOrphans").textContent = String(audit.orphans?.totalOrphaned ?? 0);
  el("kpiDrift").textContent = String(audit.permissionDiff?.highRiskCount ?? 0);

  if (out) {
    out.textContent = res.markdown || JSON.stringify(audit, null, 2);
  }
}

async function loadLatest() {
  const out = el("output");
  try {
    const res = await invoke("getLatest", { action: "getLatest" });
    renderAuditResult(res);
  } catch (err) {
    if (out) {
      out.textContent = `Unable to load audit snapshot: ${err?.message || String(err)}`;
    }
  }
}

async function runAuditNow() {
  const btnRun = el("btnRun");
  const out = el("output");
  if (btnRun) {
    btnRun.disabled = true;
    btnRun.textContent = "Running audit...";
  }
  try {
    const res = await invoke("runAudit", { action: "runAudit" });
    renderAuditResult(res);
  } catch (err) {
    if (out) {
      out.textContent = `Audit failed: ${err?.message || String(err)}`;
    }
  } finally {
    if (btnRun && !el("licenseBanner")?.style.display.includes("block")) {
      btnRun.disabled = false;
    }
    if (btnRun) {
      btnRun.textContent = "Run Audit Now";
    }
  }
}

function exportCsv() {
  const out = el("output");
  if (!latestCsv) {
    if (out) {
      out.textContent = "No audit CSV available yet. Run an audit first to generate an exportable report.";
    }
    return;
  }
  const blob = new Blob([latestCsv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "jira-hygiene-audit.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

el("btnRun")?.addEventListener("click", runAuditNow);
el("btnCsv")?.addEventListener("click", exportCsv);
loadLatest();
