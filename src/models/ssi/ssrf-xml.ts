// AI-generated (Claude)
// --- XML ------------------------------------------------------------------

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&apos;')
    .replace(/"/g, '&quot;');
}

export function attr(name: string, value: string): string {
  return ` ${name}='${escapeXml(value)}'`;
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
