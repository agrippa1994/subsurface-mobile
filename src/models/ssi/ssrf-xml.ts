// AI-generated (Claude)
// SSRF as text. Attributes come in the order given, and one with nothing to say is left out,
// which is how the format spells "not recorded".

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&apos;')
    .replace(/"/g, '&quot;');
}

type Attributes = Record<string, string | null | undefined>;

function attributes(given: Attributes): string {
  return Object.entries(given)
    .map(([name, value]) => (value ? ` ${name}='${escapeXml(value)}'` : ''))
    .join('');
}

/** An element without content. */
export function tag(name: string, given: Attributes): string {
  return `  <${name}${attributes(given)} />\n`;
}

/** An element around others. */
export function wrap(name: string, given: Attributes, content: string): string {
  return `<${name}${attributes(given)}>\n${content}</${name}>\n`;
}

/** A figure with its unit, or nothing for one that was not recorded. */
export function amount(value: number | null, digits: number, unit: string): string | null {
  return value === null ? null : `${fixed(value, digits)}${unit}`;
}

export function fixed(value: number, digits: number): string {
  return String(Math.round(value * 10 ** digits) / 10 ** digits);
}

/** "12:05 min", the only form SSRF has for a duration. */
export function minutes(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')} min`;
}

export function element(name: string, text: string): string {
  return text === '' ? '' : `  <${name}>${escapeXml(text)}</${name}>\n`;
}
