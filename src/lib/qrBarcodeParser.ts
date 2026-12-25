import { FOOD_CATEGORIES, FoodCategory, StorageLocation } from '../types';
import { estimateShelfLife } from './shelfLife';

export interface ParsedScanPayload {
  rawText: string;
  kind: 'barcode' | 'qr-json' | 'qr-gs1' | 'qr-text' | 'qr-url';
  barcode?: string;
  name?: string;
  category?: FoodCategory;
  storageLocation?: StorageLocation;
  quantity?: number;
  unit?: string;
  weightKg?: number;
  expiryDate?: string;
  expirySource?: 'qr-embedded' | 'predicted';
}

function normalizeIsoDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  // YYYY-MM-DD
  const isoMatch = trimmed.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return undefined;
}

function parseGs1Expiry(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return undefined;
  if (dd === 0) dd = 28; // GS1 convention when day is 00
  if (dd < 1 || dd > 31) return undefined;
  return `20${String(yy).padStart(2, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function normalizeCategory(raw: unknown): FoodCategory | undefined {
  if (typeof raw !== 'string') return undefined;
  const match = FOOD_CATEGORIES.find((c) => c.toLowerCase() === raw.trim().toLowerCase());
  return match;
}

function normalizeLocation(raw: unknown): StorageLocation | undefined {
  if (typeof raw !== 'string') return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower.includes('fridge') || lower.includes('refrigerator') || lower.includes('chill')) return 'Refrigerator';
  if (lower.includes('freez')) return 'Freezer';
  if (lower.includes('pantry') || lower.includes('cupboard') || lower.includes('shelf')) return 'Pantry';
  if (lower.includes('counter')) return 'Countertop';
  return undefined;
}

export function parseScannedPayload(rawInput: string): ParsedScanPayload {
  const rawText = rawInput.trim();

  // 1. Plain numeric EAN-8 / UPC-A / EAN-13 / GTIN-14 barcode
  if (/^\d{8,14}$/.test(rawText)) {
    return {
      rawText,
      kind: 'barcode',
      barcode: rawText,
    };
  }

  // 2. JSON QR payload (e.g. smart grocery or custom pantry QR sticker)
  if (rawText.startsWith('{') && rawText.endsWith('}')) {
    try {
      const obj = JSON.parse(rawText) as Record<string, unknown>;
      const rawCode = obj.barcode ?? obj.gtin ?? obj.ean ?? obj.upc ?? obj.code;
      const cleanBarcode =
        typeof rawCode === 'string' || typeof rawCode === 'number'
          ? String(rawCode).replace(/[^0-9]/g, '')
          : undefined;
      const rawName = obj.name ?? obj.product ?? obj.productName ?? obj.title ?? obj.item;
      const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : undefined;
      const category = normalizeCategory(obj.category);
      const storageLocation = normalizeLocation(obj.storageLocation ?? obj.storage ?? obj.location);
      const expiryDate = normalizeIsoDate(obj.expiryDate ?? obj.expiry ?? obj.exp ?? obj.bestBefore);
      const weightVal = Number(obj.weightKg ?? obj.weight);
      const qtyVal = Number(obj.quantity ?? obj.qty);
      const unit = typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim() : undefined;

      const est = name ? estimateShelfLife({ name, category, storageLocation }) : undefined;

      return {
        rawText,
        kind: 'qr-json',
        barcode: cleanBarcode && cleanBarcode.length >= 8 ? cleanBarcode : undefined,
        name,
        category: category || est?.suggestedCategory,
        storageLocation: storageLocation || est?.suggestedLocation,
        quantity: Number.isFinite(qtyVal) && qtyVal > 0 ? qtyVal : undefined,
        unit,
        weightKg: Number.isFinite(weightVal) && weightVal > 0 ? weightVal : undefined,
        expiryDate: expiryDate || est?.expiryDate,
        expirySource: expiryDate ? 'qr-embedded' : 'predicted',
      };
    } catch {
      // Continue to other QR formats
    }
  }

  // 3. GS1 Digital Link or GS1-128 QR code: /01/<gtin>/17/<yymmdd> or (01)<gtin>(17)<yymmdd>
  const gs1GtinMatch = rawText.match(/(?:\/01\/|\(01\))(\d{8,14})/);
  const gs1ExpMatch = rawText.match(/(?:\/17\/|\(17\))(\d{6})/);
  if (gs1GtinMatch) {
    const expiryDate = gs1ExpMatch ? parseGs1Expiry(gs1ExpMatch[1]) : undefined;
    return {
      rawText,
      kind: 'qr-gs1',
      barcode: gs1GtinMatch[1],
      expiryDate,
      expirySource: expiryDate ? 'qr-embedded' : 'predicted',
    };
  }

  // 4. URL QR payload containing barcode / GTIN query params or path segments
  if (/^https?:\/\//i.test(rawText)) {
    try {
      const url = new URL(rawText);
      const paramCode =
        url.searchParams.get('barcode') ||
        url.searchParams.get('gtin') ||
        url.searchParams.get('ean') ||
        url.searchParams.get('upc') ||
        url.searchParams.get('code');
      const cleanedParam = paramCode ? paramCode.replace(/[^0-9]/g, '') : '';
      const pathDigits = url.pathname.match(/(\d{8,14})/);
      const detectedBarcode =
        cleanedParam.length >= 8 ? cleanedParam : pathDigits ? pathDigits[1] : undefined;
      const expParam = normalizeIsoDate(
        url.searchParams.get('exp') || url.searchParams.get('expiry') || url.searchParams.get('bestBefore')
      );
      const nameParam = url.searchParams.get('name') || url.searchParams.get('product');
      return {
        rawText,
        kind: 'qr-url',
        barcode: detectedBarcode,
        name: nameParam ? nameParam.trim() : undefined,
        expiryDate: expParam,
        expirySource: expParam ? 'qr-embedded' : 'predicted',
      };
    } catch {
      // Fallback below
    }
  }

  // 5. Key-value / structured text QR or plain product label text
  const nameLine = rawText.match(/(?:name|product|item)\s*[:=-]\s*([^\n;|]+)/i);
  const expLine = rawText.match(/(?:exp(?:iry)?|best\s*before|use\s*by)\s*[:=-]\s*([^\n;|]+)/i);
  const storageLine = rawText.match(/(?:storage|location|store\s*in)\s*[:=-]\s*([^\n;|]+)/i);
  const embeddedCode = rawText.match(/\b(\d{8,14})\b/);

  const extractedName = nameLine?.[1]?.trim() || (!embeddedCode ? rawText.split(/\r?\n/)[0].trim().slice(0, 80) : undefined);
  const extractedExpiry = expLine ? normalizeIsoDate(expLine[1]) : normalizeIsoDate(rawText);
  const extractedLocation = storageLine ? normalizeLocation(storageLine[1]) : undefined;
  const est = extractedName ? estimateShelfLife({ name: extractedName, storageLocation: extractedLocation }) : undefined;

  return {
    rawText,
    kind: embeddedCode && !extractedName ? 'barcode' : 'qr-text',
    barcode: embeddedCode ? embeddedCode[1] : undefined,
    name: extractedName,
    category: est?.suggestedCategory,
    storageLocation: extractedLocation || est?.suggestedLocation,
    expiryDate: extractedExpiry || est?.expiryDate,
    expirySource: extractedExpiry ? 'qr-embedded' : 'predicted',
  };
}
