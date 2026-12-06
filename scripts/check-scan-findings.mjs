#!/usr/bin/env node
// Gate for the scanners that do not run inside the JS test suite: Trivy image,
// filesystem and IaC scans, and the ZAP baseline. It mirrors
// check-semgrep-findings.mjs deliberately, one acceptance grammar for every
// scanner: a finding with no entry fails, an entry past its expiry fails even
// though the finding still matches, and an entry that matches nothing fails as
// stale. A missing report is a failure, not a clean scan.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { isCalendarDate } from './lib/calendar-date.mjs';

export const SEVERITY_ORDER = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const ZAP_RISK_SEVERITY = new Map([
  ['0', 'UNKNOWN'],
  ['1', 'LOW'],
  ['2', 'MEDIUM'],
  ['3', 'HIGH'],
]);

const ENTRY_FIELDS = [
  'id',
  'scanner',
  'owner',
  'expires',
  'reason',
  'locations',
  'otherinfo',
  'evidence',
];

function severityRank(severity) {
  const index = SEVERITY_ORDER.indexOf(String(severity ?? '').toUpperCase());
  return index === -1 ? 0 : index;
}

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function optionalArray(value) {
  return value === undefined || Array.isArray(value);
}

// The JSON schema Trivy has written since 0.20; the pinned image in
// .github/workflows/security-scanning.yml still writes it.
const TRIVY_SCHEMA_VERSION = 2;

/**
 * Why a document is not a report the named scanner wrote, or nothing when it is.
 * A document that is not recognisably the scanner's earns no clean credit: an
 * unrelated object has no findings because it is not a scan, not because the
 * scan was clean. Trivy omits an empty Results, so its absence alone is not a
 * failure; the report is recognised by its schema version and artifact instead.
 */
export function reportContractFailures(scanner, report) {
  const failures = [];
  if (scanner === 'trivy') {
    if (
      !isRecord(report) ||
      report.SchemaVersion !== TRIVY_SCHEMA_VERSION ||
      !isText(report.ArtifactName) ||
      !isText(report.ArtifactType)
    ) {
      return [
        `the report is not a Trivy JSON report (it needs SchemaVersion ${TRIVY_SCHEMA_VERSION}, ArtifactName and ArtifactType), so it proves no clean scan.`,
      ];
    }
    if (!optionalArray(report.Results)) {
      return ['the Trivy report Results is not a list, so its findings cannot be read.'];
    }
    (report.Results ?? []).forEach((result, index) => {
      if (!isRecord(result) || typeof result.Target !== 'string') {
        failures.push(`the Trivy report Results[${index}] names no Target.`);
        return;
      }
      for (const field of ['Vulnerabilities', 'Misconfigurations', 'Secrets']) {
        if (!optionalArray(result[field])) {
          failures.push(`the Trivy report Results[${index}].${field} is not a list.`);
        }
      }
    });
    return failures;
  }
  if (scanner === 'zap') {
    if (!isRecord(report) || !isText(report['@version']) || !Array.isArray(report.site)) {
      return [
        'the report is not a ZAP JSON report (it needs @version and a site list), so it proves no clean scan.',
      ];
    }
    if (report.site.length === 0) {
      return ['the ZAP report scanned no site; a baseline against a target always names it.'];
    }
    report.site.forEach((site, index) => {
      if (!isRecord(site) || !isText(site['@name']) || !Array.isArray(site.alerts)) {
        failures.push(`the ZAP report site[${index}] needs an @name and an alerts list.`);
        return;
      }
      site.alerts.forEach((alert, alertIndex) => {
        if (
          !isRecord(alert) ||
          !(isText(alert.alertRef) || isText(alert.pluginid)) ||
          !isText(String(alert.riskcode ?? '')) ||
          !optionalArray(alert.instances)
        ) {
          failures.push(
            `the ZAP report site[${index}].alerts[${alertIndex}] needs a plugin id, a risk code and an instances list.`,
          );
        }
      });
    });
    return failures;
  }
  return [`no report contract is known for ${scanner}.`];
}

export function normalizeTrivyReport(report) {
  const findings = [];
  for (const result of report?.Results ?? []) {
    const target = result?.Target ?? '<unknown target>';
    for (const vulnerability of result?.Vulnerabilities ?? []) {
      findings.push({
        id: vulnerability?.VulnerabilityID ?? '<unknown>',
        location: vulnerability?.PkgName
          ? `${target}:${vulnerability.PkgName}@${vulnerability.InstalledVersion ?? '?'}`
          : target,
        severity: String(vulnerability?.Severity ?? 'UNKNOWN').toUpperCase(),
        title: vulnerability?.Title ?? vulnerability?.PkgName ?? '',
        scanner: 'trivy',
      });
    }
    for (const misconfiguration of result?.Misconfigurations ?? []) {
      findings.push({
        id: misconfiguration?.ID ?? misconfiguration?.AVDID ?? '<unknown>',
        location: target,
        severity: String(misconfiguration?.Severity ?? 'UNKNOWN').toUpperCase(),
        title: misconfiguration?.Title ?? '',
        scanner: 'trivy',
      });
    }
    for (const secret of result?.Secrets ?? []) {
      findings.push({
        id: secret?.RuleID ?? '<unknown>',
        location: secret?.StartLine ? `${target}:${secret.StartLine}` : target,
        severity: String(secret?.Severity ?? 'CRITICAL').toUpperCase(),
        title: secret?.Title ?? '',
        scanner: 'trivy',
      });
    }
  }
  return findings;
}

export function normalizeZapReport(report) {
  const findings = [];
  for (const site of report?.site ?? []) {
    const siteUrl = site?.['@name'] ?? '<unknown url>';
    for (const alert of site?.alerts ?? []) {
      const instances = alert?.instances?.length > 0 ? alert.instances : [{}];
      const seen = new Set();
      for (const instance of instances) {
        const location = instance?.uri ?? siteUrl;
        const evidence = instance?.evidence ?? '';
        const otherinfo = instance?.otherinfo ?? '';
        const key = JSON.stringify([location, evidence, otherinfo]);
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push({
          id: alert?.alertRef ?? alert?.pluginid ?? '<unknown>',
          location,
          severity: ZAP_RISK_SEVERITY.get(String(alert?.riskcode ?? '0')) ?? 'UNKNOWN',
          title: alert?.alert ?? alert?.name ?? '',
          scanner: 'zap',
          evidence,
          otherinfo,
        });
      }
    }
  }
  return findings;
}

export function parseAllowlist(document, { allowlistPath, today, fail }) {
  if (!document || !Array.isArray(document.entries)) {
    fail(`${allowlistPath} must be an object with an "entries" array.`);
    return [];
  }

  const parsed = [];
  document.entries.forEach((entry, index) => {
    const label = `${allowlistPath} entries[${index}]`;
    if (typeof entry?.id !== 'string' || entry.id.length === 0) {
      fail(`${label} must set "id" to the scanner finding id it accepts.`);
      return;
    }
    const unread = Object.keys(entry).filter((key) => !ENTRY_FIELDS.includes(key));
    if (unread.length > 0) {
      fail(
        `${label} (${entry.id}) sets ${unread.map((key) => `"${key}"`).join(', ')}, which the gate does not read. An entry takes only ${ENTRY_FIELDS.slice(0, -1).join(', ')} and ${ENTRY_FIELDS.at(-1)}, and a misspelled scope or pin would accept every instance of ${entry.id}.`,
      );
      return;
    }
    if (typeof entry.scanner !== 'string' || !['trivy', 'zap'].includes(entry.scanner)) {
      fail(`${label} (${entry.id}) must set "scanner" to "trivy" or "zap".`);
      return;
    }
    if (typeof entry.owner !== 'string' || !entry.owner.startsWith('@')) {
      fail(`${label} (${entry.id}) must set "owner" to a GitHub handle or team.`);
      return;
    }
    if (typeof entry.reason !== 'string' || entry.reason.trim().length === 0) {
      fail(`${label} (${entry.id}) must set "reason" to why the finding is accepted.`);
      return;
    }
    if (!isCalendarDate(entry.expires)) {
      fail(`${label} (${entry.id}) must set "expires" to a real calendar date in YYYY-MM-DD form.`);
      return;
    }
    if (entry.expires < today) {
      fail(
        `${label} (${entry.id}) expired on ${entry.expires}. ${entry.owner} must fix the finding or re-triage the acceptance.`,
      );
      return;
    }
    if (entry.locations !== undefined) {
      if (
        !Array.isArray(entry.locations) ||
        entry.locations.length === 0 ||
        entry.locations.some((value) => typeof value !== 'string')
      ) {
        fail(
          `${label} (${entry.id}) "locations" must be a non-empty array of substrings; omit it to accept everywhere.`,
        );
        return;
      }
      if (entry.scanner === 'zap' && entry.locations.some((value) => urlScope(value) === null)) {
        fail(
          `${label} (${entry.id}) "locations" for a zap entry must be absolute http or https URLs with no query or fragment.`,
        );
        return;
      }
    }
    if (entry.otherinfo !== undefined && (entry.scanner !== 'zap' || !isText(entry.otherinfo))) {
      fail(
        `${label} (${entry.id}) "otherinfo" belongs to a zap entry and is the line of other info every instance has to carry.`,
      );
      return;
    }
    if (
      entry.evidence !== undefined &&
      (entry.scanner !== 'zap' ||
        !Array.isArray(entry.evidence) ||
        entry.evidence.length === 0 ||
        !entry.evidence.every(isText))
    ) {
      fail(
        `${label} (${entry.id}) "evidence" belongs to a zap entry and is a non-empty array of substrings, one of which every instance's evidence has to contain.`,
      );
      return;
    }
    parsed.push({ ...entry, matched: 0 });
  });

  return parsed;
}

function urlScope(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.search !== '' || url.hash !== '') {
    return null;
  }
  return url;
}

function withinUrlScope(location, candidate) {
  const scope = urlScope(candidate);
  if (scope === null || !URL.canParse(location)) return false;
  const url = new URL(location);
  if (url.origin !== scope.origin) return false;
  const below = scope.pathname.endsWith('/') ? scope.pathname : `${scope.pathname}/`;
  return url.pathname === scope.pathname || url.pathname.startsWith(below);
}

function carriesPins(entry, finding) {
  const lines = (finding.otherinfo ?? '').split('\n').map((line) => line.trim());
  if (entry.otherinfo !== undefined && !lines.includes(entry.otherinfo.trim())) return false;
  return (
    entry.evidence === undefined ||
    entry.evidence.some((value) => (finding.evidence ?? '').includes(value))
  );
}

function matches(entry, finding) {
  if (entry.scanner !== finding.scanner) return false;
  if (entry.id !== finding.id) return false;
  if (!carriesPins(entry, finding)) return false;
  if (entry.locations === undefined) return true;
  return entry.locations.some((candidate) =>
    finding.scanner === 'zap'
      ? withinUrlScope(finding.location, candidate)
      : finding.location.includes(candidate),
  );
}

export function gateFindings({ findings, allowlist, minSeverity, scanner, fail }) {
  const floor = severityRank(minSeverity);
  const inScope = findings.filter(
    (finding) => finding.scanner === scanner && severityRank(finding.severity) >= floor,
  );

  for (const finding of inScope) {
    const entry = allowlist.find((candidate) => matches(candidate, finding));
    if (entry) {
      entry.matched += 1;
      continue;
    }
    const detail = (finding.otherinfo || finding.evidence || '').replace(/\s+/gu, ' ').trim();
    const summary =
      `unaccepted: ${finding.location} [${finding.severity}] ${finding.id}, ${finding.title}`.trim();
    fail(detail ? `${summary} (${detail})` : summary);
  }

  for (const entry of allowlist) {
    if (entry.scanner !== scanner) continue;
    if (entry.matched === 0) {
      fail(
        `stale: the allowlist entry for ${entry.id} matched nothing in this ${scanner} report. Delete it, an acceptance nobody can point at reads as reviewed when it is not.`,
      );
    }
  }

  return inScope;
}

function readJson(filePath, label, fail) {
  if (!fs.existsSync(filePath)) {
    fail(`${label} not found at ${filePath}. A missing report is not a clean scan.`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    fail(`${label} at ${filePath} is not valid JSON: ${error.message}`);
    return null;
  }
}

function main() {
  const args = process.argv.slice(2);
  const allowlistOnly = args.includes('--allowlist-only');
  const readFlag = (name, fallback) => {
    const index = args.indexOf(name);
    return index === -1 ? fallback : args[index + 1];
  };
  const scanner = readFlag('--format', 'trivy');
  const minSeverity = (readFlag('--min-severity', 'HIGH') ?? 'HIGH').toUpperCase();
  const positional = args.filter((value, index) => {
    if (value.startsWith('--')) return false;
    return !args[index - 1]?.startsWith('--');
  });

  const errors = [];
  const fail = (message) => errors.push(message);

  if (!['trivy', 'zap'].includes(scanner)) {
    fail(`--format must be "trivy" or "zap", got "${scanner}".`);
  }
  if (!SEVERITY_ORDER.includes(minSeverity)) {
    fail(`--min-severity must be one of ${SEVERITY_ORDER.join(', ')}, got "${minSeverity}".`);
  }

  const allowlistPath = path.resolve(
    process.cwd(),
    readFlag('--allowlist', 'scripts/scan-allowlist.json'),
  );
  const allowlist = parseAllowlist(readJson(allowlistPath, 'Scan allowlist', fail), {
    allowlistPath,
    today: new Date().toISOString().slice(0, 10),
    fail,
  });

  if (!allowlistOnly && errors.length === 0) {
    const reportPath = path.resolve(process.cwd(), positional[0] ?? 'scan-results.json');
    const report = readJson(reportPath, `${scanner} report`, fail);
    // readJson has already failed a missing or unparsable file; a file holding
    // JSON null or a bare value still has to meet the contract.
    const readable = errors.length === 0;
    const contract = readable ? reportContractFailures(scanner, report) : [];
    for (const message of contract) fail(`${scanner} report at ${reportPath}: ${message}`);
    if (readable && contract.length === 0) {
      const findings =
        scanner === 'trivy' ? normalizeTrivyReport(report) : normalizeZapReport(report);
      const inScope = gateFindings({ findings, allowlist, minSeverity, scanner, fail });
      if (errors.length === 0) {
        console.log(
          `${scanner} gate passed: ${inScope.length} finding(s) at or above ${minSeverity}, every one accounted for.`,
        );
      }
    }
  } else if (errors.length === 0) {
    console.log(`Scan allowlist valid: ${allowlist.length} unexpired entry(ies).`);
  }

  if (errors.length > 0) {
    console.error(`${scanner} scan gate FAILED:`);
    for (const error of errors) console.error(`- ${error}`);
    console.error(
      `Fix the finding, or add an entry with id, scanner, owner, expires and reason to ${allowlistPath}.`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
