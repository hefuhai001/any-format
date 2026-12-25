import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanInline, parseInlineRuns } from '../../src/adapters/blocks/inline.js';
import { parseMarkdownBlocks } from '../../src/adapters/blocks/parse.js';
import { blocksToSlides } from '../../src/adapters/pptx/write.js';
import { convert } from '../../src/index.js';

describe('parseMarkdownBlocks code fences', () => {
  it('accepts info strings with spaces or punctuation', () => {
    assert.deepEqual(parseMarkdownBlocks('```js html\ncode\n```'), [
      { type: 'code', lang: 'js', text: 'code' },
    ]);
    assert.deepEqual(parseMarkdownBlocks('```c++\nint x;\n```'), [
      { type: 'code', lang: 'c++', text: 'int x;' },
    ]);
    assert.deepEqual(parseMarkdownBlocks('```ts title=demo\nlet a = 1;\n```'), [
      { type: 'code', lang: 'ts', text: 'let a = 1;' },
    ]);
  });

  it('terminates on fence lines that are not closed', () => {
    assert.deepEqual(parseMarkdownBlocks('```js html\ncode'), [
      { type: 'code', lang: 'js', text: 'code' },
    ]);
  });

  it('keeps parsing blocks after a fence with an info string', () => {
    assert.deepEqual(parseMarkdownBlocks('```js html\ncode\n```\n\n# After'), [
      { type: 'code', lang: 'js', text: 'code' },
      { type: 'heading', level: 1, text: 'After' },
    ]);
  });

  it('converts markdown with a spaced fence info string to docx', async () => {
    const result = await convert('```js html\nconst a = 1;\n```', 'markdown', 'docx');
    assert.ok((result.data as Uint8Array).byteLength > 0);
  });
});

describe('parseMarkdownBlocks lists', () => {
  it('preserves nested list levels and item markers', () => {
    assert.deepEqual(parseMarkdownBlocks('- a\n  - b\n- c'), [
      {
        type: 'list',
        ordered: false,
        items: ['a', 'b', 'c'],
        levels: [0, 1, 0],
        orderedItems: [false, false, false],
      },
    ]);
    assert.deepEqual(parseMarkdownBlocks('1. a\n   1. b\n2. c'), [
      {
        type: 'list',
        ordered: true,
        items: ['a', 'b', 'c'],
        levels: [0, 1, 0],
        orderedItems: [true, true, true],
      },
    ]);
  });

  it('indents nested items in pptx slides', () => {
    assert.deepEqual(blocksToSlides(parseMarkdownBlocks('- a\n  - b')), [
      { title: 'Untitled', body: ['a', '  b'] },
    ]);
  });
});

describe('inline markers', () => {
  it('keeps underscores inside identifiers', () => {
    assert.equal(cleanInline('file_name_here and a_b_c'), 'file_name_here and a_b_c');
    assert.deepEqual(parseInlineRuns('file_name_here'), [{ text: 'file_name_here' }]);
  });

  it('does not treat double underscores inside words as emphasis', () => {
    assert.equal(cleanInline('a__b__c'), 'a__b__c');
    assert.deepEqual(parseInlineRuns('a__b__c'), [{ text: 'a__b__c' }]);
  });

  it('still strips and tokenizes real emphasis', () => {
    assert.equal(cleanInline('_italic_ and __bold__ and *star* and **strong**'), 'italic and bold and star and strong');
    assert.deepEqual(parseInlineRuns('_italic_ and __bold__'), [
      { text: 'italic', italic: true },
      { text: ' and ' },
      { text: 'bold', bold: true },
    ]);
  });

  it('turns image syntax into its alt text', () => {
    assert.deepEqual(parseInlineRuns('![alt](img.png)'), [{ text: 'alt' }]);
    assert.deepEqual(parseInlineRuns('before ![alt](img.png) after'), [
      { text: 'before ' },
      { text: 'alt' },
      { text: ' after' },
    ]);
  });

  it('tokenizes triple and nested emphasis', () => {
    assert.deepEqual(parseInlineRuns('***both***'), [{ text: 'both', bold: true, italic: true }]);
    assert.deepEqual(parseInlineRuns('**bold *italic***'), [
      { text: 'bold ', bold: true },
      { text: 'italic', bold: true, italic: true },
    ]);
    assert.deepEqual(parseInlineRuns('*italic **bold***'), [
      { text: 'italic ', italic: true },
      { text: 'bold', italic: true, bold: true },
    ]);
    assert.deepEqual(parseInlineRuns('__bold _italic___'), [
      { text: 'bold ', bold: true },
      { text: 'italic', bold: true, italic: true },
    ]);
    assert.equal(cleanInline('**bold *italic***'), 'bold italic');
    assert.equal(cleanInline('__bold _italic___'), 'bold italic');
  });

  it('strips strikethrough markers and keeps spaced asterisks literal', () => {
    assert.deepEqual(parseInlineRuns('~~gone~~'), [{ text: 'gone' }]);
    assert.equal(cleanInline('a * b * c'), 'a * b * c');
  });
});
