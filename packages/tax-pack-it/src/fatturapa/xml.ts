/**
 * A tiny, deterministic XML serializer for FatturaPA (no dependency needed). Text and attribute
 * values are always escaped; elements are indented with two spaces and end with a newline.
 */
export interface XmlElement {
  readonly name: string;
  readonly attributes?: Readonly<Record<string, string>>;
  readonly children?: readonly XmlChild[];
}

export type XmlChild = XmlElement | string;

export function element(
  name: string,
  children?: readonly XmlChild[],
  attributes?: Readonly<Record<string, string>>,
): XmlElement {
  return {
    name,
    ...(children === undefined ? {} : { children }),
    ...(attributes === undefined ? {} : { attributes }),
  };
}

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

function indent(depth: number): string {
  return "  ".repeat(depth);
}

function renderAttributes(attributes: Readonly<Record<string, string>> | undefined): string {
  if (attributes === undefined) return "";
  return Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escapeXml(value)}"`)
    .join("");
}

function renderChild(child: XmlChild, depth: number): string {
  if (typeof child === "string") return `${indent(depth)}${escapeXml(child)}`;
  const open = `${indent(depth)}<${child.name}${renderAttributes(child.attributes)}`;
  const children = child.children;
  if (children === undefined || children.length === 0) return `${open}/>`;
  const [only] = children;
  if (children.length === 1 && typeof only === "string") {
    return `${open}>${escapeXml(only)}</${child.name}>`;
  }
  const inner = children.map((item) => renderChild(item, depth + 1)).join("\n");
  return `${open}>\n${inner}\n${indent(depth)}</${child.name}>`;
}

/** Serializes a document with the XML declaration and a trailing newline. */
export function serializeXml(root: XmlElement): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${renderChild(root, 0)}\n`;
}
