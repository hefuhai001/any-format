import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { htmlToMarkdown } from '../../src/converters/html-to-markdown/index.js';

const ctx = {} as never;

const render = (input: string, options?: Parameters<typeof htmlToMarkdown.convert>[1]) =>
  htmlToMarkdown.convert(input, options ?? {}, ctx) as string;

describe('html -> markdown headings and blocks', () => {
  it('renders atx headings for every level', () => {
    for (let level = 1; level <= 6; level += 1) {
      assert.equal(render(`<h${level}>T</h${level}>`), `${'#'.repeat(level)} T\n`);
    }
  });

  it('renders setext headings when requested', () => {
    assert.equal(render('<h1>T</h1>', { headingStyle: 'setext' }), 'T\n===\n');
    assert.equal(render('<h2>TT</h2>', { headingStyle: 'setext' }), 'TT\n---\n');
    // h3 has no setext form and stays atx.
    assert.match(render('<h3>T</h3>', { headingStyle: 'setext' }), /^### T/);
  });

  it('renders paragraphs without extra blank lines at the edges', () => {
    assert.equal(render('<p>one</p><p>two</p>'), 'one\n\ntwo\n');
  });

  it('renders horizontal rules', () => {
    assert.equal(render('<hr>'), '---\n');
  });

  it('turns br into a hard line break', () => {
    assert.match(render('<p>a<br>b</p>'), /a {2}\nb/);
  });

  it('turns br outside block elements into a hard line break', () => {
    assert.equal(render('<div>a<br>b</div>'), 'a  \nb\n');
    assert.equal(render('a<br>b'), 'a  \nb\n');
  });

  it('collapses div boundaries into paragraph breaks', () => {
    assert.equal(render('<div>a</div><div>b</div>'), 'a\n\nb\n');
  });

  it('renders blockquotes line by line', () => {
    assert.match(render('<blockquote><p>a</p><p>b</p></blockquote>'), /> a\n>\n> b/);
  });
});

describe('html -> markdown lists', () => {
  it('renders unordered lists with the default bullet', () => {
    assert.equal(render('<ul><li>a</li><li>b</li></ul>'), '- a\n- b\n');
  });

  it('honours bullet variants', () => {
    assert.equal(render('<ul><li>a</li></ul>', { bullet: '*' }), '* a\n');
    assert.equal(render('<ul><li>a</li></ul>', { bullet: '+' }), '+ a\n');
  });

  it('numbers ordered lists', () => {
    assert.equal(render('<ol><li>a</li><li>b</li></ol>'), '1. a\n2. b\n');
  });

  it('indents nested lists under their parent', () => {
    const markdown = render('<ul><li>outer<ul><li>inner</li></ul></li></ul>');
    assert.match(markdown, /^- outer\n {3}- inner/);
  });

  it('indents continuation content inside an item', () => {
    assert.match(render('<ul><li>a<br>b</li></ul>'), /- a\n {3}b/);
  });
});

describe('html -> markdown code', () => {
  it('keeps the language hint from the class name', () => {
    assert.match(render('<pre><code class="language-js">let a = 1;</code></pre>'), /^```js\nlet a = 1;\n```$/m);
  });

  it('renders code blocks without a language', () => {
    assert.match(render('<pre><code>x</code></pre>'), /^```\nx\n```$/m);
  });

  it('handles a bare pre element', () => {
    assert.match(render('<pre>raw\nlines</pre>'), /^```\nraw\nlines\n```$/m);
  });

  it('decodes entities inside code and inlines', () => {
    assert.match(render('<pre><code>a &lt; b</code></pre>'), /a < b/);
    assert.match(render('<p>a &amp; b</p>'), /a & b/);
  });

  it('preserves inline code fences', () => {
    assert.equal(render('<p>use <code>x</code></p>'), 'use `x`\n');
  });
});

describe('html -> markdown tables', () => {
  it('renders a markdown table', () => {
    const markdown = render('<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>');
    assert.equal(markdown, '| a | b |\n| --- | --- |\n| 1 | 2 |\n');
  });

  it('escapes pipes and flattens newlines in cells', () => {
    const markdown = render('<table><tr><th>a</th></tr><tr><td>x|y<br>z</td></tr></table>');
    assert.match(markdown, /x\\\|y<br>z/);
  });
});

describe('html -> markdown wrapping', () => {
  it('wraps long paragraphs at the requested width', () => {
    const source = 'word '.repeat(12).trim();
    const markdown = render(`<p>${source}</p>`, { wrap: 20 });
    const lines = markdown.trimEnd().split('\n');
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(line.length <= 20, line);
    assert.equal(lines.join(' '), source);
  });

  it('does not wrap code blocks, tables or headings', () => {
    const title = 'Title '.repeat(10).trim();
    const code = 'x'.repeat(80);
    const markdown = render(
      `<h1>${title}</h1><pre><code>${code}</code></pre><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>`,
      { wrap: 20 },
    );
    assert.match(markdown, new RegExp(`^# ${title}$`, 'm'));
    assert.match(markdown, new RegExp(code));
    assert.match(markdown, /\| a \| b \|/);
  });

  it('wraps list items and blockquotes with hanging indentation', () => {
    const list = render(`<ul><li>${'item '.repeat(8).trim()}</li></ul>`, { wrap: 20 });
    const listLines = list.trimEnd().split('\n');
    assert.ok(listLines.length > 1);
    assert.match(listLines[0]!, /^- item/);
    for (const line of listLines.slice(1)) assert.match(line, /^ {2}\S/);

    const quote = render(`<blockquote><p>${'quote '.repeat(8).trim()}</p></blockquote>`, { wrap: 20 });
    const quoteLines = quote.trimEnd().split('\n');
    assert.ok(quoteLines.length > 1);
    for (const line of quoteLines) assert.match(line, /^> /);
  });

  it('keeps inline links intact when wrapping', () => {
    const markdown = render('<p>see <a href="https://example.com/a/b">a link label</a> now</p>', { wrap: 20 });
    assert.match(markdown, /\[a link label\]\(https:\/\/example\.com\/a\/b\)/);
  });
});

describe('html -> markdown inline', () => {
  it('renders emphasis and strikethrough', () => {
    assert.equal(render('<p><strong>b</strong></p>'), '**b**\n');
    assert.equal(render('<p><b>b</b></p>'), '**b**\n');
    assert.equal(render('<p><em>i</em></p>'), '*i*\n');
    assert.equal(render('<p><i>i</i></p>'), '*i*\n');
    assert.equal(render('<p><del>d</del></p>'), '~~d~~\n');
    assert.equal(render('<p><mark>m</mark></p>'), '==m==\n');
  });

  it('renders links and images', () => {
    assert.equal(render('<p><a href="https://a.b">label</a></p>'), '[label](https://a.b)\n');
    // Autolink syntax would be mistaken for a tag by the final strip pass.
    assert.equal(render('<p><a href="https://a.b">https://a.b</a></p>'), '[https://a.b](https://a.b)\n');
    assert.equal(render('<p><img src="i.png" alt="alt"></p>'), '![alt](i.png)\n');
    assert.equal(render('<p><img alt="alt" src="i.png"></p>'), '![alt](i.png)\n');
  });

  it('strips unknown tags but keeps their text', () => {
    assert.equal(render('<p><custom>kept</custom></p>'), 'kept\n');
  });

  it('drops comments, scripts and styles', () => {
    assert.equal(render('<!-- hidden --><style>.a{}</style><script>1</script><p>shown</p>'), 'shown\n');
  });

  it('handles an empty document', () => {
    assert.equal(render(''), '\n');
  });

  it('escapes markdown syntax in text nodes', () => {
    assert.equal(render('<p># not heading</p>'), '\\# not heading\n');
    assert.equal(render('<p>1. item</p>'), '1\\. item\n');
    assert.equal(render('<p>1) item</p>'), '1\\) item\n');
    assert.equal(render('<p>---</p>'), '\\---\n');
    assert.equal(render('<p>[not](link)</p>'), '\\[not\\](link)\n');
    assert.equal(render('<p>~~not~~</p>'), '\\~\\~not\\~\\~\n');
    assert.equal(render('<p>2 * 3 * 4</p>'), '2 \\* 3 \\* 4\n');
    assert.equal(render('<p>a_b_c</p>'), 'a\\_b\\_c\n');
  });

  it('drops unsafe link and image URLs', () => {
    assert.equal(render('<p><a href="javascript:alert(1)">x</a></p>'), 'x\n');
    assert.equal(render('<p><img src="javascript:alert(1)" alt="x"></p>'), 'x\n');
    assert.equal(render('<p><a href="data:text/html;base64,xxx">x</a></p>'), 'x\n');
  });

  it('keeps entity-encoded tag text as literal text', () => {
    assert.equal(render('<p>&lt;b&gt;hi&lt;/b&gt;</p>'), '\\<b>hi\\</b>\n');
    assert.equal(render('<p>&lt;img src=x&gt;</p>'), '\\<img src=x>\n');
    assert.equal(render('<p>&lt;br&gt;</p>'), '\\<br>\n');
    assert.equal(render('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'), '\\<script>alert(1)\\</script>\n');
  });

  it('keeps images without alt text and formatting inside links', () => {
    assert.equal(render('<p><img src="x.png"></p>'), '![](x.png)\n');
    assert.equal(render('<p><a href="https://x"><strong>bold</strong></a></p>'), '[**bold**](https://x)\n');
    assert.equal(render('<p><a href="https://x"><img src="i.png" alt="a"></a></p>'), '[![a](i.png)](https://x)\n');
  });

  it('preserves nested list order and ordered list start values', () => {
    assert.equal(
      render('<ul><li>a<ol><li>1</li></ol><ul><li>b</li></ul></li></ul>'),
      '- a\n   1. 1\n   - b\n',
    );
    assert.equal(
      render('<ul><li>a<ul><li>b</li></ul><ol><li>1</li></ol></li></ul>'),
      '- a\n   - b\n   1. 1\n',
    );
    assert.equal(render('<ol start="3"><li>a</li><li>b</li></ol>'), '3. a\n4. b\n');
  });

  it('keeps list continuation indentation when wrapping', () => {
    const markdown = render('<ul><li>a<br>b c d e f g h i j k l m n o p</li></ul>', { wrap: 10 });
    assert.match(markdown, /^- a\n {3}b/);
  });

  it('uses a longer fence for inline code containing backticks', () => {
    assert.equal(render('<p><code>a`b</code></p>'), '``a`b``\n');
  });
});
