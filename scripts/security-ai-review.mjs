import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const OUTPUT_MARKDOWN = "security-ai-review.md";
const MODEL = process.env.SECURITY_AI_MODEL || "openai/gpt-4o-mini";
const ENDPOINT =
  process.env.SECURITY_AI_ENDPOINT ||
  "https://models.github.ai/inference/chat/completions";
const MAX_DIFF_CHARS = 14000;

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
      description: `${shortSha(base)}...${shortSha(head)}`,
      diffArgs: ["diff", "--unified=20", base, head, "--"]
    };
  }

  return {
    description: "working tree",
    diffArgs: ["diff", "--unified=20", "HEAD", "--"]
  };
}

function shortSha(value) {
  return value?.length > 12 ? value.slice(0, 7) : value || "unknown";
}

function redactSensitiveValues(text) {
  return text
    .replace(
      /\b(api[_-]?key|access[_-]?token|auth[_-]?token|secret|password)\b\s*[:=]\s*["'][^"'\n]+["']/gi,
      "$1=[REDACTED]"
    )
    .replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/\b[A-Za-z0-9+/]{32,}={0,2}\b/g, "[REDACTED_LONG_TOKEN]");
}

function truncate(text, maxChars) {
  if (text.length <= maxChars) {
    return text;
  }

  return `${text.slice(0, maxChars)}\n\n[Diff truncated to ${maxChars} characters]`;
}

function readOptional(path, fallback = "") {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return fallback;
  }
}

function buildPrompt({ deterministicSummary, diff, target }) {
  return [
    "Review this GitHub push for security and privacy risk.",
    "",
    "Project context:",
    "- Static browser app for posture coaching.",
    "- Uses camera and device orientation APIs.",
    "- Current CI already runs ESLint, Stylelint, and HTMLHint.",
    "",
    "Instructions:",
    "- Act like GitHub Copilot doing a concise security review.",
    "- Focus on concrete risks introduced by the diff.",
    "- Mention false positives if the deterministic scanner is only flagging review-sensitive files.",
    "- Do not invent vulnerabilities that are not supported by the diff.",
    "- Keep the response short and useful for the GitHub Actions summary.",
    "- Use markdown with these headings: Verdict, Findings, Suggested follow-up.",
    "",
    `Compared range: ${target.description}`,
    "",
    "Deterministic scanner summary:",
    "```md",
    deterministicSummary,
    "```",
    "",
    "Redacted git diff:",
    "```diff",
    diff,
    "```"
  ].join("\n");
}

async function requestAiReview(prompt) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return [
      "## AI Security Audit",
      "",
      "Skipped locally because `GITHUB_TOKEN` is not set. In GitHub Actions this step uses GitHub Models with `models: read` permission."
    ].join("\n");
  }

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are GitHub Copilot acting as a security reviewer inside GitHub Actions."
        },
        {
          role: "user",
          content: prompt
        }
      ]
    })
  });

  const body = await response.text();
  if (!response.ok) {
    return [
      "## AI Security Audit",
      "",
      `GitHub Models request failed with HTTP ${response.status}.`,
      "",
      "```text",
      body.slice(0, 2000),
      "```"
    ].join("\n");
  }

  const payload = JSON.parse(body);
  const content = payload.choices?.[0]?.message?.content?.trim();

  return ["## AI Security Audit", "", content || "No AI review content returned."].join(
    "\n"
  );
}

const target = resolveDiffTarget();
const deterministicSummary = readOptional(
  "security-review.md",
  "Deterministic security review summary was not available."
);
const rawDiff = runGit(target.diffArgs, "");
const redactedDiff = truncate(redactSensitiveValues(rawDiff), MAX_DIFF_CHARS);
const prompt = buildPrompt({
  deterministicSummary,
  diff: redactedDiff,
  target
});

try {
  const markdown = await requestAiReview(prompt);
  writeFileSync(OUTPUT_MARKDOWN, `${markdown}\n`);
} catch (error) {
  writeFileSync(
    OUTPUT_MARKDOWN,
    [
      "## AI Security Audit",
      "",
      "AI review failed before a response was returned.",
      "",
      "```text",
      error instanceof Error ? error.message : String(error),
      "```"
    ].join("\n")
  );
}
