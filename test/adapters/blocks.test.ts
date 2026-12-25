import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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
