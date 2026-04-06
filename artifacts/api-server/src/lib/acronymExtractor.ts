const ACRONYM_PATTERN = /([A-Z][A-Za-z\s&/-]+?)\s*\(([A-Z][A-Z0-9]{1,10})\)/g;

const REVERSE_PATTERN = /\(([A-Z][A-Za-z\s&/-]+?)\)\s*\(?([A-Z][A-Z0-9]{1,10})\)?/g;

export function extractAcronymsFromText(
  text: string,
): Map<string, string> {
  const results = new Map<string, string>();

  let match: RegExpExecArray | null;

  ACRONYM_PATTERN.lastIndex = 0;
  while ((match = ACRONYM_PATTERN.exec(text)) !== null) {
    const fullForm = match[1].trim();
    const acronym = match[2].trim();
    if (isValidAcronym(acronym, fullForm)) {
      results.set(acronym, fullForm);
    }
  }

  REVERSE_PATTERN.lastIndex = 0;
  while ((match = REVERSE_PATTERN.exec(text)) !== null) {
    const fullForm = match[1].trim();
    const acronym = match[2].trim();
    if (isValidAcronym(acronym, fullForm)) {
      if (!results.has(acronym)) {
        results.set(acronym, fullForm);
      }
    }
  }

  return results;
}

function isValidAcronym(acronym: string, fullForm: string): boolean {
  if (acronym.length < 2 || acronym.length > 10) return false;
  if (fullForm.length < 3) return false;
  if (!/^[A-Z][A-Z0-9]+$/.test(acronym)) return false;

  const words = fullForm.split(/[\s&/-]+/).filter((w) => w.length > 0);
  if (words.length < 2) return false;

  const firstLetters = words
    .filter((w) => w[0] === w[0].toUpperCase())
    .map((w) => w[0].toUpperCase())
    .join("");

  if (firstLetters.length === 0) return false;

  return firstLetters[0] === acronym[0];
}

export function extractAcronymsFromChunks(
  chunks: { content: string }[],
): Map<string, string> {
  const combined = new Map<string, string>();
  for (const chunk of chunks) {
    const found = extractAcronymsFromText(chunk.content);
    for (const [acronym, fullForm] of found) {
      if (!combined.has(acronym)) {
        combined.set(acronym, fullForm);
      }
    }
  }
  return combined;
}
