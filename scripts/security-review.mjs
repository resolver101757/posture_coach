import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

const OUTPUT_MARKDOWN = "security-review.md";
const OUTPUT_JSON = "security-review-result.json";
const MAX_FINDINGS = 25;

const riskPatterns = [
  {
    severity: "high",
    label: "Dynamic code execution",
    pattern: /\beval\s*\(|\bnew\s+Function\s*\(/,
    detail: "Dynamic execution can turn user-controlled strings into executable code."
  },
  {
    severity: "high",
    label: "Unsafe HTML assignment",
    pattern: /\.(innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(/,
    detail: "HTML sinks need careful review to avoid script injection."
  },
  {
    severity: "high",
    label: "document.write usage",
    pattern: /\bdocument\.write\s*\(/,
    detail: "document.write can introduce injection and loading-order risks."
  },
  {
    severity: "medium",
    label: "Token-like literal",
    pattern: /\b(api[_-]?key|access[_-]?token|auth[_-]?token|secret|password)\b\s*[:=]\s*["'][^"']{8,}["']/i,
    detail: "Token-like strings should not be committed unless they are safe examples."
  },
  {
    severity: "medium",
    label: "Browser storage of sensitive-looking value",
    pattern: /\b(localStorage|sessionStorage)\.setItem\s*\([^)]*(token|secret|password|api[_-]?key)/i,
    detail: "Sensitive values in browser storage are exposed to scripts running on the page."
  },
  {
    severity: "medium",
    label: "External script source",
    pattern: /<script\b[^>]*\bsrc=["']https?:\/\//i,
    detail: "External scripts should come from trusted, pinned sources."
  },
  {
    severity: "medium",
    label: "Powerful browser permission",
    pattern: /\bgetUserMedia\s*\(|\bpermissions\.query\s*\(|\bDeviceOrientationEvent\.requestPermission\s*\(/,
    detail: "Camera, sensor, and permission flows affect user privacy and deserve review."
  }
];

const sensitiveFilePatterns = [
  {
    pattern: /^index\.html$/,
    detail: "Main HTML changed; review external resources and script loading."
  },
  {
    pattern: /^js\/(camera|orientation|alerts|app-bundle)\.js$/,
    detail: "Privacy-sensitive browser API code changed; review permission and user-consent behavior."
  },
  {
    pattern: /^\.github\/workflows\/.+\.ya?ml$/,
    detail: "GitHub Actions workflow changed; review permissions, triggers, and third-party actions."
  }
];

function runGit(args, fallback = "") {
  try {
    return execFileSync("git", args, { encoding: "utf8" }).trim();
  } catch {
    return fallback;
  }
}

function isAllZeroSha(value) {
  return /^0+$/.test(value ?? "");
}

function resolveDiffTarget() {
  const head = process.env.SECURITY_REVIEW_HEAD || process.env.GITHUB_SHA || "HEAD";
  const requestedBase = process.env.SECURITY_REVIEW_BASE || process.env.GITHUB_EVENT_BEFORE;
  const base =
    requestedBase && !isAllZeroSha(requestedBase)
      ? requestedBase
      : runGit(["rev-parse", "HEAD~1"], "");

  if (base) {
    return {
      base,
      head,
      description: `${shortSha(base)}...${shortSha(head)}`,
      diffArgs: ["diff", "--unified=0", base, head, "--"],
      nameArgs: ["diff", "--name-only", base, head, "--"]
    };
  }

  return {
    base: "",
    head,
    description: "working tree",
    diffArgs: ["diff", "--unified=0", "HEAD", "--"],
    nameArgs: ["diff", "--name-only", "HEAD", "--"]
  };
}

function shortSha(value) {
  return value?.length > 12 ? value.slice(0, 7) : value || "unknown";
}

function getChangedFiles(target) {
  return runGit(target.nameArgs, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseFindings(diffText) {
  const findings = [];
  let currentFile = "";
  let newLineNumber = 0;

  for (const line of diffText.split(/\r?\n/)) {
    const fileMatch = line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if (fileMatch) {
      currentFile = fileMatch[2];
      newLineNumber = 0;
      continue;
    }

    const hunkMatch = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      newLineNumber = Number(hunkMatch[1]);
      continue;
    }

    if (line.startsWith("+++") || line.startsWith("---")) {
      continue;
    }

    if (line.startsWith("+")) {
      const content = line.slice(1);
      for (const rule of riskPatterns) {
        if (rule.pattern.test(content)) {
          findings.push({
            severity: rule.severity,
            label: rule.label,
            file: currentFile,
            line: newLineNumber,
            detail: rule.detail,
            snippet: content.trim().slice(0, 180)
          });
        }
      }
      newLineNumber += 1;
      continue;
    }

    if (line.startsWith(" ")) {
      newLineNumber += 1;
    }
  }

  return findings.slice(0, MAX_FINDINGS);
}

function findSensitiveFileChanges(changedFiles) {
  return changedFiles.flatMap((file) =>
    sensitiveFilePatterns
      .filter((rule) => rule.pattern.test(file))
      .map((rule) => ({
        severity: "info",
        label: "Sensitive area changed",
        file,
        line: null,
        detail: rule.detail,
        snippet: ""
      }))
  );
}

function formatLocation(finding) {
  return finding.line ? `${finding.file}:${finding.line}` : finding.file;
}

function buildMarkdown({ target, changedFiles, findings }) {
  const lines = [
    "## Security Review Summary",
    "",
    `Compared: \`${target.description}\``,
    `Changed files: ${changedFiles.length}`,
    ""
  ];

  if (findings.length === 0) {
    lines.push("No risky patterns were found in this change.", "");
  } else {
    lines.push(
      "Potential risks found. These are review prompts, not confirmed vulnerabilities.",
      ""
    );

    for (const finding of findings) {
      lines.push(
        `- **${finding.severity.toUpperCase()}** ${finding.label} in \`${formatLocation(finding)}\`: ${finding.detail}`
      );
      if (finding.snippet) {
        lines.push(`  - Matched: \`${finding.snippet.replaceAll("`", "'")}\``);
      }
    }
    lines.push("");
  }

  lines.push(
    "Checked for:",
    "- Dynamic code execution",
    "- Unsafe DOM HTML sinks",
    "- External script sources",
    "- Token-like committed strings",
    "- Browser storage of sensitive-looking values",
    "- Camera, sensor, and permission-flow changes",
    "- GitHub Actions workflow changes",
    ""
  );

  return lines.join("\n");
}

function buildIssueBody(markdown) {
  const runUrl =
    process.env.GITHUB_SERVER_URL &&
    process.env.GITHUB_REPOSITORY &&
    process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : "";
  const commit = process.env.GITHUB_SHA ? shortSha(process.env.GITHUB_SHA) : "local";

  return [
    `Security review flagged potential risks in commit \`${commit}\`.`,
    runUrl ? `Workflow run: ${runUrl}` : "",
    "",
    markdown,
    "Please review the flagged changes and close this issue if they are expected."
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function writeGitHubOutputs(result) {
  if (!process.env.GITHUB_OUTPUT) {
    return;
  }

  const output = [
    `has_findings=${result.hasFindings}`,
    `issue_title<<EOF`,
    result.issueTitle,
    "EOF",
    `issue_body<<EOF`,
    result.issueBody,
    "EOF"
  ].join("\n");

  writeFileSync(process.env.GITHUB_OUTPUT, `${output}\n`, { flag: "a" });
}

const target = resolveDiffTarget();
const changedFiles = getChangedFiles(target);
const diffText = runGit(target.diffArgs, "");
const findings = [...parseFindings(diffText), ...findSensitiveFileChanges(changedFiles)];
const markdown = buildMarkdown({ target, changedFiles, findings });
const hasFindings = findings.length > 0;
const issueTitle = `Security review flagged ${findings.length} item${findings.length === 1 ? "" : "s"} in ${shortSha(target.head)}`;
const issueBody = buildIssueBody(markdown);

writeFileSync(OUTPUT_MARKDOWN, markdown);
writeFileSync(
  OUTPUT_JSON,
  JSON.stringify({ hasFindings, issueTitle, issueBody, findings }, null, 2)
);
writeGitHubOutputs({ hasFindings, issueTitle, issueBody });

if (!existsSync(OUTPUT_MARKDOWN) || !existsSync(OUTPUT_JSON)) {
  process.exitCode = 1;
}
