import { asBuffer, optionalImport } from '../loader.js';
import type { ConvertInput } from '../../core/types.js';

export interface PptxReadOptions {
  /** Include slide numbers when emitting text/markdown. Default `true`. */
  slideNumbers?: boolean;
  /** Also extract speaker notes (`ppt/notesSlides`). Default `false`. */
  notes?: boolean;
}

export interface SlideContent {
  index: number;
  lines: string[];
  /** Speaker notes attached to this slide, when `notes` is enabled. */
  notes?: string[];
}

/** Numeric suffix of `ppt/slides/slide12.xml`, used as a fallback order. */
function slideOrder(a: string, b: string): number {
  const num = (value: string) => Number(/slide(\d+)\.xml/i.exec(value)?.[1] ?? 0);
  return num(a) - num(b);
}

function xmlAttr(tag: string, name: string): string | undefined {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`, 'i');
  return pattern.exec(tag)?.[1];
}

function resolvePartPath(target: string): string {
  const normalized = target.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return normalized.slice(1);
  try {
    return decodeURIComponent(new URL(normalized, 'file:///ppt/presentation.xml').pathname.slice(1));
  } catch {
    return normalized;
  }
}

/** Follow `p:sldIdLst` and presentation relationships, falling back to filename order. */
function orderSlides(files: Record<string, Uint8Array>, sortedKeys: string[]): string[] {
  const presentation = files['ppt/presentation.xml'];
  const rels = files['ppt/_rels/presentation.xml.rels'];
  if (!presentation || !rels) return sortedKeys;

  const presentationXml = new TextDecoder().decode(presentation);
  const relsXml = new TextDecoder().decode(rels);
  const targets = new Map<string, string>();

  for (const tag of relsXml.match(/<Relationship\b[^>]*>/gi) ?? []) {
    const id = xmlAttr(tag, 'Id');
    const target = xmlAttr(tag, 'Target');
    if (id && target) targets.set(id, resolvePartPath(target));
  }

  const ordered: string[] = [];
  const seen = new Set<string>();
  const list = /<p:sldIdLst\b[^>]*>([\s\S]*?)<\/p:sldIdLst>/i.exec(presentationXml)?.[1] ?? '';

  for (const tag of list.match(/<p:sldId\b[^>]*>/gi) ?? []) {
    const id = xmlAttr(tag, 'r:id');
    const target = id ? targets.get(id) : undefined;
    if (target && files[target] && !seen.has(target)) {
      ordered.push(target);
      seen.add(target);
    }
  }

  for (const key of sortedKeys) {
    if (!seen.has(key)) ordered.push(key);
  }

  return ordered.length > 0 ? ordered : sortedKeys;
}

export function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Collect one string per `<a:p>` paragraph, joining its `<a:t>` runs. */
export function extractParagraphs(xml: string): string[] {
  const paragraphs: string[] = [];
  const paragraphRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  let match: RegExpExecArray | null;

  while ((match = paragraphRe.exec(xml))) {
    const runs = [...match[1]!.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)].map((run) => decodeXml(run[1]!));
    const text = runs.join('').trim();
    if (text) paragraphs.push(text);
  }
  return paragraphs;
}

/**
 * Notes ships a placeholder slide-number field (`<a:fld>`) that would leak into
 * the text as a stray digit; drop those fields before collecting paragraphs.
 */
export function extractNotes(xml: string): string[] {
  return extractParagraphs(xml.replace(/<a:fld\b[\s\S]*?<\/a:fld>/g, ''));
}

/**
 * Resolve a slide's notes part through its relationship file
 * (`ppt/slides/_rels/slideN.xml.rels`): notes filenames carry their own
 * numbering, so `slide3.xml` may point at `notesSlide7.xml`.
 */
export function findNotesPart(files: Record<string, Uint8Array>, slideKey: string): string | undefined {
  const name = slideKey.slice(slideKey.lastIndexOf('/') + 1);
  const rels = files[`ppt/slides/_rels/${name}.rels`];
  if (!rels) return undefined;

  const xml = new TextDecoder().decode(rels);
  const target = /Target="([^"]*notesSlide\d+\.xml)"/i.exec(xml)?.[1];
  if (!target) return undefined;

  // Relationship targets are relative to `ppt/slides/`, e.g. `../notesSlides/notesSlide1.xml`.
  const normalized = target.startsWith('/')
    ? target.slice(1)
    : new URL(target, 'file:///ppt/slides/').pathname.slice(1);
  return files[normalized] ? normalized : undefined;
}

export async function readSlides(input: ConvertInput, options: PptxReadOptions = {}): Promise<SlideContent[]> {
  const mod = await optionalImport('fflate', 'fflate unzips the .pptx OOXML container');
  const { unzipSync, strFromU8 } = mod.default ?? mod;
  const files = unzipSync(new Uint8Array(asBuffer(input, 'pptx'))) as Record<string, Uint8Array>;

  const sortedKeys = Object.keys(files)
    .filter((key) => /^ppt\/slides\/[^/]+\.xml$/i.test(key))
    .sort(slideOrder);

  if (sortedKeys.length === 0) {
    throw new Error('No slides found — the input does not look like a valid .pptx file');
  }

  const keys = orderSlides(files, sortedKeys);

  return keys.map((key, index) => {
    const slide: SlideContent = { index: index + 1, lines: extractParagraphs(strFromU8(files[key]!)) };

    if (options.notes) {
      const notesKey = findNotesPart(files, key);
      if (notesKey) slide.notes = extractNotes(strFromU8(files[notesKey]!));
    }

    return slide;
  });
}
