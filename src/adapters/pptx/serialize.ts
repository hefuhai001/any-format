import { escapeText } from '../../converters/escape.js';
import type { PptxReadOptions, SlideContent } from './read.js';

export function slidesToText(slides: SlideContent[], options: PptxReadOptions = {}): string {
  const numbering = options.slideNumbers ?? true;
  return slides
    .map((slide) => {
      const header = numbering ? `[Slide ${slide.index}]` : '';
      const notes = slide.notes?.length ? ['[Notes]', ...slide.notes] : [];
      return [header, ...slide.lines, ...notes].filter(Boolean).join('\n');
    })
    .join('\n\n');
}

export function slidesToMarkdown(slides: SlideContent[], options: PptxReadOptions = {}): string {
  const numbering = options.slideNumbers ?? true;
  return slides
    .map((slide) => {
      const [title, ...rest] = slide.lines;
      const heading = `## ${numbering ? `${slide.index}. ` : ''}${title ?? 'Untitled'}`;
      const notes = slide.notes?.length
        ? ['', '> **Notes**', ...slide.notes.map((line) => `> ${line}`)]
        : [];
      return [heading, ...rest.map((line) => `- ${line}`), ...notes].join('\n');
    })
    .join('\n\n---\n\n');
}

export function slidesToHtml(slides: SlideContent[]): string {
  return slides
    .map((slide) => {
      const [title, ...rest] = slide.lines;
      const body = rest.map((line) => `<li>${escapeText(line)}</li>`).join('');
      const notes = slide.notes?.length
        ? `<aside class="notes">${slide.notes.map((line) => escapeText(line)).join('<br>')}</aside>`
        : '';
      return (
        '<section class="slide">\n' +
        `<h2>${escapeText(title ?? '')}</h2>\n` +
        `${body ? `<ul>${body}</ul>` : ''}\n` +
        `${notes ? `${notes}\n` : ''}` +
        '</section>'
      );
    })
    .join('\n');
}
