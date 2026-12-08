// Ported from task-pilot (src/sources/jira/adf.ts).
// Convert Atlassian Document Format (Jira Cloud API v3 rich text) to simple Markdown.
// Unknown nodes fall back to their children's text, so nothing is silently lost.

export interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: AdfNode[];
}

/** Accepts ADF, a plain string (Jira Server returns wiki text) or nothing. */
export function adfToText(input: unknown): string {
  if (input === null || input === undefined) return "";
  if (typeof input === "string") return input.trim();
  if (!isNode(input)) return "";
  return block(input, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isNode(value: unknown): value is AdfNode {
  return typeof value === "object" && value !== null && typeof (value as AdfNode).type === "string";
}

function attr(node: AdfNode, name: string): string | undefined {
  const value = node.attrs?.[name];
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}

function children(node: AdfNode): AdfNode[] {
  return Array.isArray(node.content) ? node.content.filter(isNode) : [];
}

function inline(nodes: AdfNode[]): string {
  return nodes.map(inlineNode).join("");
}

function inlineNode(node: AdfNode): string {
  switch (node.type) {
    case "text":
      return applyMarks(node.text ?? "", node.marks ?? []);
    case "hardBreak":
      return "\n";
    case "mention":
      return attr(node, "text") ?? "@user";
    case "emoji":
      return attr(node, "text") ?? attr(node, "shortName") ?? "";
    case "inlineCard":
      return attr(node, "url") ?? "";
    case "status":
      return `[${attr(node, "text") ?? ""}]`;
    case "date": {
      const ts = Number(attr(node, "timestamp"));
      return Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : "";
    }
    case "placeholder":
      return "";
    default:
      return inline(children(node));
  }
}

function applyMarks(text: string, marks: NonNullable<AdfNode["marks"]>): string {
  let out = text;
  for (const mark of marks) {
    switch (mark.type) {
      case "code":
        out = `\`${out}\``;
        break;
      case "strong":
        out = `**${out}**`;
        break;
      case "em":
        out = `*${out}*`;
        break;
      case "strike":
        out = `~~${out}~~`;
        break;
      case "link": {
        const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : undefined;
        if (href && href !== out) out = `[${out}](${href})`;
        break;
      }
    }
  }
  return out;
}

/** Render a block node. `indent` prefixes every line (used for nested lists and quotes). */
function block(node: AdfNode, indent: string): string {
  const kids = children(node);
  switch (node.type) {
    case "doc":
      return blocks(kids, indent);
    case "paragraph":
      return prefixLines(inline(kids), indent);
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(attr(node, "level")) || 1));
      return `${indent}${"#".repeat(level)} ${inline(kids)}`;
    }
    case "bulletList":
      return kids.map((item) => listItem(item, indent, "- ")).join("\n");
    case "orderedList": {
      const start = Number(attr(node, "order")) || 1;
      return kids.map((item, i) => listItem(item, indent, `${start + i}. `)).join("\n");
    }
    case "taskList":
      return kids.map((item) => listItem(item, indent, attr(item, "state") === "DONE" ? "- [x] " : "- [ ] ")).join("\n");
    case "decisionList":
      return kids.map((item) => listItem(item, indent, "- ")).join("\n");
    case "codeBlock": {
      const lang = attr(node, "language") ?? "";
      const code = kids.map((k) => k.text ?? "").join("");
      return prefixLines("```" + lang + "\n" + code + "\n```", indent);
    }
    case "blockquote":
      return blocks(kids, indent + "> ");
    case "panel":
      return blocks(kids, indent + "> ");
    case "rule":
      return `${indent}---`;
    case "expand":
    case "nestedExpand": {
      const title = attr(node, "title");
      const body = blocks(kids, indent);
      return title ? `${indent}**${title}**\n\n${body}` : body;
    }
    case "table":
      return table(node, indent);
    case "mediaSingle":
    case "mediaGroup":
    case "media":
      return `${indent}[đính kèm]`;
    case "blockCard":
    case "embedCard":
      return `${indent}${attr(node, "url") ?? ""}`;
    default:
      // Inline node at block level, or an unknown block: keep its text.
      return kids.length > 0 && kids.every((k) => isBlockType(k.type)) ? blocks(kids, indent) : prefixLines(inlineNode(node), indent);
  }
}

function blocks(nodes: AdfNode[], indent: string): string {
  return nodes
    .map((n) => block(n, indent))
    .filter((s) => s.trim() !== "")
    // Blank line between blocks; inside a quote the blank line keeps the "> " marker.
    .join(`\n${indent.trimEnd()}\n`);
}

function listItem(item: AdfNode, indent: string, bullet: string): string {
  const kids = children(item);
  // taskItem/decisionItem hold inline content directly; listItem holds blocks.
  const firstKid = kids[0];
  if (!firstKid || !isBlockType(firstKid.type)) {
    return `${indent}${bullet}${inline(kids)}`;
  }
  const pad = " ".repeat(bullet.length);
  const rest = kids.slice(1);
  const head = `${indent}${bullet}${block(firstKid, "").replace(/\n/g, `\n${indent}${pad}`)}`;
  const tail = rest.map((k) => block(k, indent + pad));
  return [head, ...tail].join("\n");
}

function table(node: AdfNode, indent: string): string {
  const rows = children(node).map((row) =>
    children(row).map((cell) => blocks(children(cell), "").replace(/\n+/g, " ").replace(/\|/g, "\\|")),
  );
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (cells: string[]) => `${indent}| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const separator = `${indent}|${" --- |".repeat(width)}`;
  return [line(rows[0] ?? []), separator, ...rows.slice(1).map(line)].join("\n");
}

function prefixLines(text: string, indent: string): string {
  if (!indent) return text;
  return text
    .split("\n")
    .map((l) => indent + l)
    .join("\n");
}

const BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "decisionList",
  "codeBlock",
  "blockquote",
  "panel",
  "rule",
  "expand",
  "nestedExpand",
  "table",
  "mediaSingle",
  "mediaGroup",
  "blockCard",
  "embedCard",
]);

function isBlockType(type: string): boolean {
  return BLOCK_TYPES.has(type);
}
