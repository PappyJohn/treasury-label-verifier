export type BeverageType = "distilledSpirits" | "wine" | "maltBeverage";

export type ApplicationFields = {
  beverageType: BeverageType;
  imported: boolean;
  brandName: string;
  fancifulName?: string;
  classType: string;
  grapeVarietals?: string;
  wineAppellation?: string;
  alcoholContent: string;
  netContents: string;
  bottlerName: string;
  countryOfOrigin: string;
  warningText: string;
};

export type ApplicationFormMetadata = {
  serialNumber: string;
  sourceOfProduct: "Domestic" | "Imported";
  productType: "Wine" | "Distilled spirits" | "Malt beverages";
  permitNumber: string;
  formulaId: string;
  applicationType: string;
  resubmissionTtbId?: string;
  containerInformation?: string;
};

export type PublicColaReference = {
  ttbId: string;
  brandName: string;
  holder: string;
  status: "Approved" | "Expired" | "Surrendered" | "Revoked";
  approvedDate: string;
  confidence: number;
  note: string;
};

export type ApplicationRecord = {
  id: string;
  applicant: string;
  receivedDate: string;
  sourceSystem: string;
  queueStatus: string;
  labelHints: string[];
  form: ApplicationFormMetadata;
  fields: ApplicationFields;
  sampleLabelText: string;
  publicRegistryReferences: PublicColaReference[];
};

export type CheckStatus = "pass" | "review" | "fail";
type TextFieldKey = Exclude<keyof ApplicationFields, "beverageType" | "imported">;

export type CheckResult = {
  key: TextFieldKey | "warning";
  label: string;
  expected: string;
  found: string;
  status: CheckStatus;
  confidence: number;
  details: string;
};

export type GuidanceNote = {
  title: string;
  body: string;
};

export type VerificationSummary = {
  status: CheckStatus;
  passCount: number;
  reviewCount: number;
  failCount: number;
  results: CheckResult[];
};

export const standardGovernmentWarning =
  "GOVERNMENT WARNING: (1) According to the Surgeon General, women should not drink alcoholic beverages during pregnancy because of the risk of birth defects. (2) Consumption of alcoholic beverages impairs your ability to drive a car or operate machinery, and may cause health problems.";

export const sampleFields: ApplicationFields = {
  beverageType: "distilledSpirits",
  imported: false,
  brandName: "OLD TOM DISTILLERY",
  classType: "Kentucky Straight Bourbon Whiskey",
  alcoholContent: "45% Alc./Vol. (90 Proof)",
  netContents: "750 mL",
  bottlerName: "Old Tom Distillery, Frankfort, KY",
  countryOfOrigin: "United States",
  warningText: standardGovernmentWarning
};

export const sampleLabelText = `OLD TOM DISTILLERY
Kentucky Straight Bourbon Whiskey
45% Alc./Vol. (90 Proof)
750 mL
Bottled by Old Tom Distillery, Frankfort, KY
Product of the United States

GOVERNMENT WARNING: (1) According to the Surgeon General, women should not drink alcoholic beverages during pregnancy because of the risk of birth defects. (2) Consumption of alcoholic beverages impairs your ability to drive a car or operate machinery, and may cause health problems.`;

const fieldLabels: Record<TextFieldKey, string> = {
  brandName: "Brand name",
  fancifulName: "Fanciful name",
  classType: "Class/type",
  grapeVarietals: "Grape varietal(s)",
  wineAppellation: "Wine appellation",
  alcoholContent: "Alcohol content",
  netContents: "Net contents",
  bottlerName: "Bottler/producer",
  countryOfOrigin: "Country of origin",
  warningText: "Government warning"
};

export function verifyLabel(rawText: string, fields: ApplicationFields): VerificationSummary {
  const text = rawText.trim();
  const results: CheckResult[] = [
    fuzzyField("brandName", fields.brandName, text, 0.86),
    fields.fancifulName ? fuzzyField("fancifulName", fields.fancifulName, text, 0.82) : null,
    fuzzyField("classType", fields.classType, text, 0.82),
    fields.beverageType === "wine" && fields.grapeVarietals ? fuzzyField("grapeVarietals", fields.grapeVarietals, text, 0.78) : null,
    fields.beverageType === "wine" && fields.wineAppellation ? fuzzyField("wineAppellation", fields.wineAppellation, text, 0.78) : null,
    alcoholCheck(fields.alcoholContent, text),
    netContentsCheck(fields.netContents, text),
    fuzzyField("bottlerName", fields.bottlerName, text, 0.72),
    fuzzyField("countryOfOrigin", fields.countryOfOrigin, text, 0.78),
    warningCheck(fields.warningText, text)
  ].filter(Boolean) as CheckResult[];

  const passCount = results.filter((item) => item.status === "pass").length;
  const reviewCount = results.filter((item) => item.status === "review").length;
  const failCount = results.filter((item) => item.status === "fail").length;
  const status: CheckStatus = failCount > 0 ? "fail" : reviewCount > 0 ? "review" : "pass";

  return { status, passCount, reviewCount, failCount, results };
}

export function getTtbGuidance(fields: ApplicationFields): GuidanceNote[] {
  const notes: GuidanceNote[] = [
    {
      title: "Government warning review",
      body: `For beverages containing at least 0.5% alcohol by volume, TTB requires the health warning statement. OCR can check wording and the all-caps header, but a human reviewer should still confirm bold header styling, separation from other text, contrast, and legibility. ${warningTypeSizeNote(fields.netContents)}`
    }
  ];

  if (fields.beverageType === "distilledSpirits") {
    notes.push({
      title: "Distilled spirits same-field check",
      body: "TTB guidance says brand name, alcohol content, and class/type designation must appear in the same field of vision. This prototype verifies that those values appear in extracted text, but image layout review is still needed to confirm field of vision."
    });
  }

  if (fields.beverageType === "wine") {
    notes.push({
      title: "Wine mandatory information",
      body: `Wine labels may require brand name, class/type, alcohol content, name/address, net contents, health warning, sulfite declaration, and other disclosures. ${fields.imported ? "Country of origin is expected because this application is marked imported." : "Country of origin is generally an import-focused check in this prototype."}`
    });
  }

  if (fields.beverageType === "maltBeverage") {
    notes.push({
      title: "Malt beverage alcohol content",
      body: "TTB guidance notes that alcohol content is mandatory for malt beverages when alcohol is derived from added flavors or other added nonbeverage ingredients; otherwise it may be optional unless required or prohibited by state law. This prototype checks alcohol content when the application provides it."
    });
  }

  return notes;
}

function fuzzyField(
  key: TextFieldKey,
  expected: string,
  rawText: string,
  passThreshold: number
): CheckResult | null {
  if (!expected.trim()) return null;

  // Tolerant matching handles harmless review cases like case, punctuation, or
  // apostrophe differences while still surfacing uncertain OCR text for review.
  const normalizedExpected = normalize(expected);
  const normalizedText = normalize(rawText);
  const windows = slidingWindows(normalizedText, normalizedExpected.split(" ").length);
  const best = bestWindow(normalizedExpected, windows);
  const directHit = normalizedText.includes(normalizedExpected);
  const confidence = directHit ? 1 : best.score;

  let status: CheckStatus = "fail";
  if (confidence >= passThreshold) status = "pass";
  else if (confidence >= passThreshold - 0.16) status = "review";

  return {
    key,
    label: fieldLabels[key],
    expected,
    found: directHit ? expected : best.value || "No close match found",
    status,
    confidence,
    details:
      status === "pass"
        ? "Expected value appears on the label."
        : status === "review"
          ? "Close match found; reviewer should confirm capitalization, punctuation, or OCR errors."
          : "Expected value was not found with enough similarity."
  };
}

function alcoholCheck(expected: string, rawText: string): CheckResult | null {
  if (!expected.trim()) return null;

  const expectedValues = extractAlcoholValues(expected);
  const labelValues = extractAlcoholValues(rawText);
  const match = findNumericMatch(expectedValues, labelValues, 0.25);

  let status: CheckStatus = "fail";
  if (match) status = "pass";
  else if (labelValues.length > 0) status = "review";

  return {
    key: "alcoholContent",
    label: fieldLabels.alcoholContent,
    expected,
    found: labelValues.length ? describeNumbers(labelValues, "% ABV") : "No ABV or proof found",
    status,
    confidence: match ? 1 : labelValues.length ? 0.62 : 0,
    details:
      status === "pass"
        ? "Alcohol value matches, including proof-to-ABV equivalence."
        : status === "review"
          ? "Alcohol value found, but it does not clearly match the application."
          : "No alcohol value was detected on the label."
  };
}

function netContentsCheck(expected: string, rawText: string): CheckResult | null {
  if (!expected.trim()) return null;

  const expectedValues = extractNetContents(expected);
  const labelValues = extractNetContents(rawText);
  const match = findNumericMatch(expectedValues, labelValues, 3);

  let status: CheckStatus = "fail";
  if (match) status = "pass";
  else if (labelValues.length > 0) status = "review";

  return {
    key: "netContents",
    label: fieldLabels.netContents,
    expected,
    found: labelValues.length ? describeNumbers(labelValues, "mL") : "No net contents found",
    status,
    confidence: match ? 1 : labelValues.length ? 0.58 : 0,
    details:
      status === "pass"
        ? "Net contents match after unit normalization."
        : status === "review"
          ? "A volume was found, but it does not clearly match the application."
          : "No supported volume unit was detected on the label."
  };
}

function warningCheck(expected: string, rawText: string): CheckResult {
  const expectedWarning = expected.trim() || standardGovernmentWarning;
  const normalizedExpected = normalize(expectedWarning);
  const normalizedText = normalize(rawText);
  // The all-caps warning header is a hard requirement. Visual checks such as
  // boldness, contrast, and type size remain manual in this text-only verifier.
  const headerPresent = /GOVERNMENT\s+WARNING\s*:/m.test(rawText);
  const headerLoose = normalizedText.includes("government warning");

  const keyPhrases = [
    "according to the surgeon general",
    "women should not drink alcoholic beverages during pregnancy",
    "risk of birth defects",
    "impairs your ability to drive a car or operate machinery",
    "may cause health problems"
  ];

  const phraseHits = keyPhrases.filter((phrase) => normalizedText.includes(normalize(phrase))).length;
  const wordingScore = phraseHits / keyPhrases.length;
  const fullScore = normalizedText.includes(normalizedExpected)
    ? 1
    : Math.max(wordingScore, bestWindow(normalizedExpected, slidingWindows(normalizedText, 24)).score);

  let status: CheckStatus = "fail";
  if (headerPresent && fullScore >= 0.9) status = "pass";
  else if (headerPresent && fullScore >= 0.62) status = "review";

  const detail =
    status === "pass"
      ? "Required warning appears present with the required all-caps header."
      : status === "review"
        ? "Warning header is present, but the language is incomplete or uncertain; reviewer should confirm exact wording and formatting."
        : headerLoose
          ? "Warning language appears present, but the required all-caps GOVERNMENT WARNING: header was not detected."
          : "Required government warning was not detected.";

  return {
    key: "warning",
    label: "Government warning",
    expected: expectedWarning,
    found: headerLoose ? `${phraseHits}/${keyPhrases.length} required warning phrases detected` : "Warning header not found",
    status,
    confidence: headerPresent ? Math.max(fullScore, 0.85) : Math.min(fullScore, 0.55),
    details: detail
  };
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}%.\s]/gu, " ")
    .replace(/\bcorp\b/g, "corporation")
    .replace(/\bco\b/g, "company")
    .replace(/\s+/g, " ")
    .trim();
}

function slidingWindows(text: string, expectedWordCount: number): string[] {
  const words = text.split(" ").filter(Boolean);
  if (!words.length) return [];
  const sizes = new Set([
    Math.max(1, expectedWordCount - 2),
    Math.max(1, expectedWordCount - 1),
    Math.max(1, expectedWordCount),
    expectedWordCount + 1,
    expectedWordCount + 2
  ]);

  const windows: string[] = [];
  for (const size of sizes) {
    for (let index = 0; index <= words.length - size; index += 1) {
      windows.push(words.slice(index, index + size).join(" "));
    }
  }
  return windows;
}

function bestWindow(expected: string, windows: string[]): { value: string; score: number } {
  return windows.reduce(
    (best, value) => {
      const score = similarity(expected, value);
      return score > best.score ? { value, score } : best;
    },
    { value: "", score: 0 }
  );
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const distance = levenshtein(a, b);
  return 1 - distance / Math.max(a.length, b.length);
}

function levenshtein(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  const current = Array.from({ length: b.length + 1 }, () => 0);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[j] =
        a[i - 1] === b[j - 1]
          ? previous[j - 1]
          : Math.min(previous[j - 1] + 1, current[j - 1] + 1, previous[j] + 1);
    }
    previous.splice(0, previous.length, ...current);
  }

  return previous[b.length];
}

function extractAlcoholValues(value: string): number[] {
  const results: number[] = [];
  const percentPattern = /(\d+(?:\.\d+)?)\s*(?:%|percent|per\s*cent|alc\.?\s*\/?\s*vol\.?|abv)/gi;
  const proofPattern = /(\d+(?:\.\d+)?)\s*proof/gi;

  for (const match of value.matchAll(percentPattern)) {
    results.push(Number(match[1]));
  }
  for (const match of value.matchAll(proofPattern)) {
    results.push(Number(match[1]) / 2);
  }

  return uniqueRounded(results);
}

function extractNetContents(value: string): number[] {
  const results: number[] = [];
  const volumePattern = /(\d+(?:\.\d+)?)\s*(ml|milliliters?|l|liters?|litres?|cl|oz|fl\.?\s*oz\.?)/gi;

  for (const match of value.matchAll(volumePattern)) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase().replace(/\s+/g, "");
    if (unit.startsWith("ml") || unit.startsWith("milliliter")) results.push(amount);
    else if (unit === "l" || unit.startsWith("liter") || unit.startsWith("litre")) results.push(amount * 1000);
    else if (unit === "cl") results.push(amount * 10);
    else if (unit.includes("oz")) results.push(amount * 29.5735);
  }

  return uniqueRounded(results);
}

function warningTypeSizeNote(netContents: string): string {
  const volumes = extractNetContents(netContents);
  if (!volumes.length) return "Minimum warning type size could not be estimated because net contents were not parsed.";

  const largest = Math.max(...volumes);
  if (largest > 3000) return "Based on net contents, the warning text should be at least 3 mm.";
  if (largest > 237) return "Based on net contents, the warning text should be at least 2 mm.";
  return "Based on net contents, the warning text should be at least 1 mm.";
}

function findNumericMatch(expected: number[], found: number[], tolerance: number): boolean {
  return expected.some((target) => found.some((candidate) => Math.abs(target - candidate) <= tolerance));
}

function uniqueRounded(values: number[]): number[] {
  return [...new Set(values.filter(Number.isFinite).map((value) => Math.round(value * 100) / 100))];
}

function describeNumbers(values: number[], unit: string): string {
  return values.map((value) => `${value}${unit}`).join(", ");
}
