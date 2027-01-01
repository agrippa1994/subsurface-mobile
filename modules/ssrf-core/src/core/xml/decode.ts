// AI-generated (Claude)
// The text of an XML file from its bytes. Hermes' TextDecoder knows only UTF-8, so the other
// encodings dive programs on Windows write are decoded here. Like core/parse-xml.cpp, what
// cannot be read as it says it is gets read as ISO-8859-1.

/** The upper half of each encoding, from 0x80. The lower half is ASCII. */
const UPPER_HALVES: Record<string, string> = {
  'windows-1250':
    '€\u0081‚\u0083„…†‡\u0088‰Š‹ŚŤŽŹ\u0090‘’“”•–—\u0098™š›śťžź\u00a0ˇ˘Ł¤Ą¦§¨©Ş«¬\u00ad®Ż°±˛ł´' +
    'µ¶·¸ąş»Ľ˝ľżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙',
  'windows-1251':
    'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u0098™љ›њќћџ\u00a0ЎўЈ¤Ґ¦§Ё©Є«¬\u00ad®Ї°±Ііґµ¶·ё№є»јЅѕїАБВГДЕЖЗИ' +
    'ЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя',
  'windows-1252':
    '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ\u00a0¡¢£¤¥¦§¨©ª«¬\u00ad®¯°±²³´' +
    'µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ',
  'iso-8859-2':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d' +
    '\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b' +
    '\u009c\u009d\u009e\u009f\u00a0Ą˘Ł¤ĽŚ§¨ŠŞŤŹ\u00adŽŻ°ą˛ł´ľśˇ¸šşťź˝žżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐ' +
    'Ö×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙',
  'iso-8859-15':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d' +
    '\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b' +
    '\u009c\u009d\u009e\u009f\u00a0¡¢£€¥Š§š©ª«¬\u00ad®¯°±²³Žµ¶·ž¹º»ŒœŸ¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕ' +
    'Ö×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ',
};

const ALIASES: Record<string, string> = {
  utf8: 'utf-8',
  ascii: 'utf-8',
  'us-ascii': 'utf-8',
  cp1250: 'windows-1250',
  cp1251: 'windows-1251',
  cp1252: 'windows-1252',
  latin2: 'iso-8859-2',
  latin9: 'iso-8859-15',
};

/** The text of `bytes` up to the first zero byte, which ends a file for the core. */
export function decodeXml(bytes: Uint8Array): string {
  const isUtf16 =
    (bytes[0] === 0xff && bytes[1] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xff) ||
    (bytes[0] === 0x3c && bytes[1] === 0 && bytes[2] !== 0) ||
    (bytes[0] === 0 && bytes[1] === 0x3c);
  if (isUtf16) return decodeUtf16(bytes);

  const end = bytes.indexOf(0);
  const whole = end < 0 ? bytes : bytes.subarray(0, end);
  if (whole[0] === 0xef && whole[1] === 0xbb && whole[2] === 0xbf) {
    return decodeUtf8(whole.subarray(3));
  }
  const declared = declaredEncoding(whole);
  const encoding = ALIASES[declared] ?? declared;
  if (encoding === 'utf-8') return decodeUtf8(whole);
  return decodeBytes(whole, UPPER_HALVES[encoding] ?? null);
}

/** What the XML declaration says, in lower case. UTF-8 without one. */
function declaredEncoding(bytes: Uint8Array): string {
  const start = decodeBytes(bytes.subarray(0, 200), null);
  if (!/^\s*<\?xml\s/.test(start)) return 'utf-8';
  const declaration = start.slice(0, start.indexOf('?>') + 1);
  const match = /\sencoding\s*=\s*["']([\w.:-]+)["']/.exec(declaration);
  const encoding = match === null ? 'utf-8' : match[1].toLowerCase();
  // One that had UTF-16 would have shown it in its first bytes.
  return encoding.startsWith('utf-16') ? 'utf-8' : encoding;
}

function decodeUtf8(bytes: Uint8Array): string {
  const text = new TextDecoder().decode(bytes);
  // The decoder puts U+FFFD for what is not UTF-8, but a file can have one of its own.
  return text.includes('\ufffd') && !isUtf8(bytes) ? decodeBytes(bytes, null) : text;
}

function isUtf8(bytes: Uint8Array): boolean {
  let at = 0;
  while (at < bytes.length) {
    const first = bytes[at++];
    if (first < 0x80) continue;
    let more: number;
    let lowest = 0x80;
    let highest = 0xbf;
    if (first >= 0xc2 && first <= 0xdf) {
      more = 1;
    } else if (first >= 0xe0 && first <= 0xef) {
      more = 2;
      if (first === 0xe0) lowest = 0xa0;
      if (first === 0xed) highest = 0x9f;
    } else if (first >= 0xf0 && first <= 0xf4) {
      more = 3;
      if (first === 0xf0) lowest = 0x90;
      if (first === 0xf4) highest = 0x8f;
    } else {
      return false;
    }
    for (; more > 0; more--) {
      const next = bytes[at++];
      if (next === undefined || next < lowest || next > highest) return false;
      lowest = 0x80;
      highest = 0xbf;
    }
  }
  return true;
}

/** How many characters go into one call of String.fromCharCode. */
const CHUNK = 4096;

/** One character for each byte, ISO-8859-1 without an `upperHalf`. */
function decodeBytes(bytes: Uint8Array, upperHalf: string | null): string {
  const units = new Uint16Array(bytes);
  if (upperHalf !== null) {
    for (let i = 0; i < units.length; i++) {
      if (units[i] >= 0x80) units[i] = upperHalf.charCodeAt(units[i] - 0x80);
    }
  }
  return textOf(units);
}

function decodeUtf16(bytes: Uint8Array): string {
  const isBigEndian = bytes[0] === 0xfe || bytes[0] === 0;
  const from = bytes[0] >= 0xfe ? 2 : 0;
  const units = new Uint16Array((bytes.length - from) >> 1);
  for (let i = 0; i < units.length; i++) {
    const first = bytes[from + 2 * i];
    const second = bytes[from + 2 * i + 1];
    units[i] = isBigEndian ? (first << 8) | second : (second << 8) | first;
  }
  const end = units.indexOf(0);
  return textOf(end < 0 ? units : units.subarray(0, end));
}

function textOf(units: Uint16Array): string {
  const parts: string[] = [];
  for (let at = 0; at < units.length; at += CHUNK) {
    const part = units.subarray(at, at + CHUNK);
    parts.push(String.fromCharCode.apply(null, part as unknown as number[]));
  }
  return parts.join('');
}
