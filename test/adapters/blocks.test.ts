import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanInline, parseInlineRuns } from '../../src/adapters/blocks/inline.js';
import { parseMarkdownBlocks } from '../../src/adapters/blocks/parse.js';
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
});
