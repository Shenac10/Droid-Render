/**
 * Lee skin.json con la tolerancia de `org.json.JSONObject` (lo que usa osu!droid):
 * se queda con el primer objeto e ignora lo que venga después (p. ej. una `}` de más),
 * y admite comentarios y comas finales. El contenido de las cadenas no se toca.
 */
export function parseLenientJson(text: string): unknown {
  const source = text.replace(/^\uFEFF/, '');
  let out = '';
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === '"') {
      let end = i + 1;
      while (end < source.length && source[end] !== '"') end += source[end] === '\\' ? 2 : 1;
      out += source.slice(i, end + 1);
      i = end;
    } else if (c === '/' && source[i + 1] === '/') {
      while (i + 1 < source.length && source[i + 1] !== '\n') i++;
    } else if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 1;
      out += ' ';
    } else if (c === '{' || c === '[') {
      depth++;
      out += c;
    } else if (c === '}' || c === ']') {
      out = out.replace(/,\s*$/, '') + c;
      if (--depth <= 0) break;
    } else {
      out += c;
    }
  }
  return JSON.parse(out);
}
