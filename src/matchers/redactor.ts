const SENSITIVE_HEADER_RE = /^(authorization|x-api-key|api-key|cookie|set-cookie|proxy-authorization)$/i;

export function redactHeaders(headers: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    out[k] = SENSITIVE_HEADER_RE.test(k) ? '[REDACTED]' : v;
  }
  return out;
}

const CREDENTIAL = /^(password|passwd|token|accessToken|refreshToken|idToken|apiKey|xApiKey|authorization|secret|clientSecret|privateKey|apiSecret|sessionToken|cookie)$/i;

export function redactJsonBody(text: string, contentType = ''): string {
  const declared = /(?:\/|\+)json\s*(?:;|$)/i.test(contentType);
  if (!text || (!declared && !/^\s*[\[{]/.test(text))) return text;
  try {
    JSON.parse(text);
  } catch {
    return declared ? '"[REDACTED]"' : text;
  }

  // Scan validated JSON instead of reserializing it, preserving large IDs and whitespace.
  const tokens = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;
  let output = '';
  let cursor = 0;
  let token;
  while ((token = tokens.exec(text)) !== null) {
    if (!token[0].startsWith('"') || !/^\s*:/.test(text.slice(tokens.lastIndex))) continue;
    const key: string = JSON.parse(token[0]);
    if (!CREDENTIAL.test(key.replace(/[-_]/g, ''))) continue;

    tokens.exec(text); // colon
    const value = tokens.exec(text)!;
    output += text.slice(cursor, value.index) + '"[REDACTED]"';
    // A credential may itself be an object or array.
    let depth = value[0] === '[' || value[0] === '{' ? 1 : 0;
    while (depth > 0) {
      const part = tokens.exec(text)![0];
      if (part === '[' || part === '{') depth++;
      if (part === ']' || part === '}') depth--;
    }
    cursor = tokens.lastIndex;
  }
  return output + text.slice(cursor);
}
