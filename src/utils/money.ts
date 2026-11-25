export function toMinorUnits(value: string): number {
  const normalized = value.replace(/,/g, "").trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error("Invalid monetary amount");
  }

  const [whole, decimal = ""] = normalized.split(".");

  const amount = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));

  if (!Number.isSafeInteger(amount)) {
    throw new Error("Monetary amount is too large");
  }

  return amount;
}

export function fromMinorUnits(amount: number): number {
  return amount / 100;
}

export function formatMoney(amount: number, currency = "KES"): string {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fromMinorUnits(amount));
}
