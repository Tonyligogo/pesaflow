export function normalizeMessage(content: string): string {
  return content
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanCounterparty(value: string): string {
  return value
    .trim()
    .replace(/[.,;]+$/, "")
    .replace(/\s+/g, " ");
}

export function normalizePhoneNumber(value: string): string {
  const cleaned = value.replace(/[^\d+*]/g, "");

  if (/^0[17][\d*]{8}$/.test(cleaned)) {
    return `+254${cleaned.slice(1)}`;
  }

  if (/^254[17][\d*]{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }

  return cleaned;
}
