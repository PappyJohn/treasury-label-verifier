import { ApplicationRecord, sampleFields, standardGovernmentWarning } from "./verification";

export const sampleApplicationRecords: ApplicationRecord[] = [
  {
    id: "TTB-2026-0001",
    applicant: "Old Tom Distillery",
    receivedDate: "2026-03-12",
    sourceSystem: "Mock Internal COLAs Service",
    queueStatus: "Awaiting label review",
    labelHints: ["TTB-2026-0001", "old-tom", "old_tom", "old tom"],
    form: {
      serialNumber: "26-104",
      sourceOfProduct: "Domestic",
      productType: "Distilled spirits",
      permitNumber: "DSP-KY-00001",
      formulaId: "Not required for this sample",
      applicationType: "Certificate of label approval",
      containerInformation: "No blown, branded, or embossed container information disclosed."
    },
    fields: sampleFields,
    sampleLabelText: `OLD TOM DISTILLERY
Kentucky Straight Bourbon Whiskey
45% Alc./Vol. (90 Proof)
750 mL
Bottled by Old Tom Distillery, Frankfort, KY
Product of the United States

GOVERNMENT WARNING: (1) According to the Surgeon General, women should not drink alcoholic beverages during pregnancy because of the risk of birth defects. (2) Consumption of alcoholic beverages impairs your ability to drive a car or operate machinery, and may cause health problems.`,
    publicRegistryReferences: [
      {
        ttbId: "20345001000123",
        brandName: "OLD TOM DISTILLERY",
        holder: "Old Tom Distillery",
        status: "Approved",
        approvedDate: "2024-09-16",
        confidence: 0.92,
        note: "Prior public registry-style reference with the same brand and holder."
      }
    ]
  },
  {
    id: "TTB-2026-0002",
    applicant: "Sierra Valley Imports",
    receivedDate: "2026-03-18",
    sourceSystem: "Mock Internal COLAs Service",
    queueStatus: "Awaiting label review",
    labelHints: ["TTB-2026-0002", "sierra-valley", "sierra_valley", "rio claro"],
    form: {
      serialNumber: "26-205",
      sourceOfProduct: "Imported",
      productType: "Wine",
      permitNumber: "IMP-CA-00077",
      formulaId: "Not required for this sample",
      applicationType: "Certificate of label approval",
      containerInformation: "Foreign-language label text requires reviewer translation confirmation."
    },
    fields: {
      beverageType: "wine",
      imported: true,
      brandName: "Rio Claro",
      fancifulName: "Reserva",
      classType: "Malbec",
      grapeVarietals: "Malbec",
      wineAppellation: "Mendoza",
      alcoholContent: "13.5% Alc./Vol.",
      netContents: "750 mL",
      bottlerName: "Imported by Sierra Valley Imports, Sacramento, CA",
      countryOfOrigin: "Argentina",
      warningText: standardGovernmentWarning
    },
    sampleLabelText: `Rio Claro
Reserva
Malbec
Mendoza
13.5% Alc./Vol.
750 mL
Imported by Sierra Valley Imports, Sacramento, CA
Product of Argentina

GOVERNMENT WARNING: (1) According to the Surgeon General, women should not drink alcoholic beverages during pregnancy because of the risk of birth defects. (2) Consumption of alcoholic beverages impairs your ability to drive a car or operate machinery, and may cause health problems.`,
    publicRegistryReferences: [
      {
        ttbId: "24072002000451",
        brandName: "Rio Claro",
        holder: "Sierra Valley Imports",
        status: "Approved",
        approvedDate: "2025-07-02",
        confidence: 0.88,
        note: "Prior public registry-style reference for the same importer and brand family."
      }
    ]
  },
  {
    id: "TTB-2026-0003",
    applicant: "North Coast Brewing Works",
    receivedDate: "2026-03-21",
    sourceSystem: "Mock Internal COLAs Service",
    queueStatus: "Awaiting label review",
    labelHints: ["TTB-2026-0003", "north-coast", "north_coast", "fog line"],
    form: {
      serialNumber: "26-311",
      sourceOfProduct: "Domestic",
      productType: "Malt beverages",
      permitNumber: "BR-OR-00038",
      formulaId: "FONL-26-008812",
      applicationType: "Certificate of label approval",
      containerInformation: "Can artwork submitted as flattened label proof."
    },
    fields: {
      beverageType: "maltBeverage",
      imported: false,
      brandName: "Fog Line Brewing",
      fancifulName: "Citrus Haze",
      classType: "India Pale Ale",
      alcoholContent: "6.2% Alc./Vol.",
      netContents: "12 fl oz",
      bottlerName: "Brewed and canned by North Coast Brewing Works, Astoria, OR",
      countryOfOrigin: "United States",
      warningText: standardGovernmentWarning
    },
    sampleLabelText: `Fog Line Brewing
Citrus Haze
India Pale Ale
6.2% Alc./Vol.
12 fl oz
Brewed and canned by North Coast Brewing Works, Astoria, OR
Product of the United States

GOVERNMENT WARNING: (1) According to the Surgeon General, women should not drink alcoholic beverages during pregnancy because of the risk of birth defects. (2) Consumption of alcoholic beverages impairs your ability to drive a car or operate machinery, and may cause health problems.`,
    publicRegistryReferences: [
      {
        ttbId: "23288003000219",
        brandName: "Fog Line Brewing",
        holder: "North Coast Brewing Works",
        status: "Approved",
        approvedDate: "2023-10-15",
        confidence: 0.84,
        note: "Prior public registry-style reference for the same brand holder."
      }
    ]
  }
];

export async function fetchApplicationRecords(): Promise<ApplicationRecord[]> {
  return sampleApplicationRecords;
}

export function matchRecordFromFile(file: File, records: ApplicationRecord[]) {
  const fileName = file.name.toLowerCase();
  return records.find((record) => record.labelHints.some((hint) => fileName.includes(hint.toLowerCase())));
}

export function matchRecordFromFiles(files: File[], records: ApplicationRecord[]) {
  return files.map((file) => matchRecordFromFile(file, records)).find(Boolean);
}
