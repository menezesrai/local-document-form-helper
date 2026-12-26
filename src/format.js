// Normalize strings without rounding money or converting identifiers to floats.
export function formatForSite(value, format) {
  if (format === "usDate") {
    const parts = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!parts) return null;
    const [, day, month, year] = parts;
    const date = new Date(year + "-" + month + "-" + day + "T00:00:00Z");
    if (date.getUTCDate() !== +day) return null;
    return month + "/" + day + "/" + year;
  }
  if (format !== "decimal") return value;
  const amount = value.replace(/^R\$\s*/, "");
  if (/^-?\d+(?:\.\d+)?$/.test(amount)) return amount;
  if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(amount)) return null;
  return amount.replaceAll(".", "").replace(",", ".");
}
