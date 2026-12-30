/**
 * Split one line of `nmcli -t` (terse) output into its fields.
 *
 * Terse mode separates fields with `:` and escapes a literal `:` or `\` inside
 * a field as `\:` and `\\`. An SSID such as `Cafe:Guest` therefore arrives as
 * `Cafe\:Guest`; splitting on every `:` would cut it in two.
 *
 * Pure function (no I/O), so it can be unit-tested without running nmcli.
 */
export function splitTerseFields(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === "\\" && i + 1 < line.length) {
      current += line[i + 1];
      i++;
    } else if (char === ":") {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}
