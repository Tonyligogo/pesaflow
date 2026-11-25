const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

export function parseKenyanDateTime(date: string, time: string): Date | null {
  const dateMatch = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);

  const timeMatch = time.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);

  if (!dateMatch || !timeMatch) {
    return null;
  }

  const day = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);

  let year = Number(dateMatch[3]);

  if (year < 100) {
    year += 2000;
  }

  let hours = Number(timeMatch[1]);

  const minutes = Number(timeMatch[2]);
  const seconds = Number(timeMatch[3] ?? 0);

  const period = timeMatch[4].toUpperCase();

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hours < 1 ||
    hours > 12 ||
    minutes > 59 ||
    seconds > 59
  ) {
    return null;
  }

  if (period === "AM" && hours === 12) {
    hours = 0;
  }

  if (period === "PM" && hours !== 12) {
    hours += 12;
  }

  const localTimestamp = Date.UTC(
    year,
    month - 1,
    day,
    hours,
    minutes,
    seconds,
  );

  const validationDate = new Date(localTimestamp);

  if (
    validationDate.getUTCFullYear() !== year ||
    validationDate.getUTCMonth() !== month - 1 ||
    validationDate.getUTCDate() !== day
  ) {
    return null;
  }

  return new Date(localTimestamp - EAT_OFFSET_MS);
}

export function parseKenyanDate(value: string): string | null {
  const parsed = parseKenyanDateTime(value, "12:00 PM");

  if (!parsed) {
    return null;
  }

  return parsed.toISOString().slice(0, 10);
}
