import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { markdownToHtml } from '../../src/converters/markdown/index.js';

const ctx = {} as never;

const render = (input: string, options?: Parameters<typeof markdownToHtml.convert>[1]) =>
  markdownToHtml.convert(input, options ?? {}, ctx) as string;

describe('markdown -> html blocks', () => {
  it('renders every heading level', () => {
    for (let level = 1; level <= 6; level += 1) {
      assert.equal(render(`${'#'.repeat(level)} Title`), `<h${level}>Title</h${level}>`);
    }
  });

  it('does not treat seven hashes as a heading', () => {
    assert.equal(render('####### x'), '<p>####### x</p>');
  });

  it('renders paragraphs separated by blank lines', () => {
    assert.equal(render('one\n\ntwo'), '<p>one</p>\n<p>two</p>');
  });

  it('keeps soft line breaks inside a paragraph', () => {
    assert.equal(render('a\nb'), '<p>a\nb</p>');
  });

  it('renders all thematic break flavours', () => {
    for (const rule of ['---', '***', '___', '- - -']) {
      assert.equal(render(rule), '<hr>');
    }
  });

  it('renders unordered and ordered lists', () => {
    assert.equal(render('- a\n- b'), '<ul>\n<li>a</li>\n<li>b</li>\n</ul>');
    assert.equal(render('1. a\n2. b'), '<ol>\n<li>a</li>\n<li>b</li>\n</ol>');
  });

  it('renders nested lists inside the parent item', () => {
    const html = render('- outer\n  - inner');
    assert.match(html, /<li>outer\n<ul>\n<li>inner<\/li>\n<\/ul><\/li>/);
  });

  it('renders blockquotes, including multiple lines', () => {
    assert.equal(render('> quoted'), '<blockquote>\n<p>quoted</p>\n</blockquote>');
    assert.match(render('> a\n> b'), /<blockquote>[\s\S]*<p>a\nb<\/p>[\s\S]*<\/blockquote>/);
  });

  it('renders GFM tables with alignment and inline markup', () => {
    const html = render('| Name | Score |\n| :--- | ---: |\n| **A** | 10 |\n| B | 20 |');
    assert.match(html, /^<table>\n<thead>\n<tr><th style="text-align:left">Name<\/th><th style="text-align:right">Score<\/th><\/tr>\n<\/thead>/);
    assert.match(html, /<tr><td style="text-align:left"><strong>A<\/strong><\/td><td style="text-align:right">10<\/td><\/tr>/);
    assert.match(html, /<tr><td style="text-align:left">B<\/td><td style="text-align:right">20<\/td><\/tr>/);
  });

  it('renders tables without outer pipes and after a paragraph', () => {
    const html = render('intro\na | b\n--- | ---\n1 | 2');
    assert.match(html, /^<p>intro<\/p>/);
    assert.match(html, /<table>[\s\S]*<th>a<\/th><th>b<\/th>[\s\S]*<td>1<\/td><td>2<\/td>/);
  });

  it('renders fenced code blocks with and without a language', () => {
    assert.equal(render('```\nplain\n```'), '<pre><code>plain\n</code></pre>');
    assert.equal(render('```ts\nconst a = 1;\n```'), '<pre><code class="language-ts">const a = 1;\n</code></pre>');
    assert.equal(render('~~~js\nx\n~~~'), '<pre><code class="language-js">x\n</code></pre>');
  });

  it('escapes html inside code blocks', () => {
    assert.match(render('```\n<div>\n```'), /&lt;div&gt;/);
  });

  it('consumes an unterminated code fence to the end of input', () => {
    assert.equal(render('```js\nconst a = 1;'), '<pre><code class="language-js">const a = 1;\n</code></pre>');
  });

  it('returns an empty string for empty or whitespace input', () => {
    assert.equal(render(''), '');
    assert.equal(render('   \n\n  '), '');
  });

  it('renders setext headings', () => {
    assert.equal(render('Title\n==='), '<h1>Title</h1>');
    assert.equal(render('Title\n---'), '<h2>Title</h2>');
    assert.equal(render('Title\n  ---'), '<h2>Title</h2>');
    assert.equal(render('---'), '<hr>');
  });

  it('separates lists with different markers', () => {
    assert.equal(render('- a\n1. b'), '<ul>\n<li>a</li>\n</ul>\n<ol>\n<li>b</li>\n</ol>');
    assert.equal(render('1. a\n- b'), '<ol>\n<li>a</li>\n</ol>\n<ul>\n<li>b</li>\n</ul>');
    assert.equal(render('- a\n* b'), '<ul>\n<li>a</li>\n</ul>\n<ul>\n<li>b</li>\n</ul>');
  });

  it('honours ordered list start numbers and parenthesis markers', () => {
    assert.equal(render('3. a\n4. b'), '<ol start="3">\n<li>a</li>\n<li>b</li>\n</ol>');
    assert.equal(render('1) a\n2) b'), '<ol>\n<li>a</li>\n<li>b</li>\n</ol>');
  });

  it('keeps lazy continuation lines inside list items', () => {
    assert.equal(render('- a\n  b'), '<ul>\n<li>a\nb</li>\n</ul>');
    assert.equal(render('- a\n  b\n  - c'), '<ul>\n<li>a\nb\n<ul>\n<li>c</li>\n</ul></li>\n</ul>');
  });
});

describe('markdown -> html inline', () => {
  it('renders emphasis variants', () => {
    assert.equal(render('**bold**'), '<p><strong>bold</strong></p>');
    assert.equal(render('__bold__'), '<p><strong>bold</strong></p>');
    assert.equal(render('*italic*'), '<p><em>italic</em></p>');
    assert.equal(render('_italic_'), '<p><em>italic</em></p>');
    assert.equal(render('~~gone~~'), '<p><del>gone</del></p>');
  });

  it('renders inline code and escapes its content', () => {
    assert.equal(render('use `a < b` here'), '<p>use <code>a &lt; b</code> here</p>');
  });

  it('does not interpret markdown syntax inside inline code', () => {
    assert.equal(render('`a*b*c`'), '<p><code>a*b*c</code></p>');
    assert.equal(render('`[x](y)`'), '<p><code>[x](y)</code></p>');
    assert.equal(render('`![a](b)` and `~~x~~`'), '<p><code>![a](b)</code> and <code>~~x~~</code></p>');
  });

  it('escapes inline code and link attributes once when escapeHtml is set', () => {
    assert.equal(render('`a < b & c`', { escapeHtml: true }), '<p><code>a &lt; b &amp; c</code></p>');
    assert.equal(render('[x](a&b)', { escapeHtml: true }), '<p><a href="a&amp;b">x</a></p>');
    assert.equal(render('![a & b](i.png "t & t")', { escapeHtml: true }), '<p><img src="i.png" alt="a &amp; b" title="t &amp; t"></p>');
  });

  it('renders links with and without titles', () => {
    assert.match(render('[text](https://a.b)'), /<a href="https:\/\/a\.b">text<\/a>/);
    assert.match(render('[text](https://a.b "Title")'), /<a href="https:\/\/a\.b" title="Title">text<\/a>/);
  });

  it('renders images with alt text', () => {
    assert.match(render('![alt](img.png)'), /<img src="img\.png" alt="alt">/);
    assert.match(render('![alt](img.png "T")'), /title="T"/);
  });

  it('escapes quotes in attributes', () => {
    assert.match(render('[x](https://a.b?q="1")'), /&quot;/);
  });

  it('drops unsafe link schemes instead of emitting them', () => {
    for (const url of ['javascript:alert%281%29', 'JavaScript:x', 'vbscript:x', 'data:text/html;base64,xxx']) {
      const html = render(`[click](${url})`, { escapeHtml: true });
      assert.doesNotMatch(html, /<a /, url);
      assert.match(html, /<p>click<\/p>/, url);
    }
  });

  it('keeps safe link schemes and relative URLs', () => {
    assert.match(render('[a](https://a.b)'), /<a href="https:\/\/a\.b">a<\/a>/);
    assert.match(render('[a](http://a.b)'), /<a href="http:\/\/a\.b">a<\/a>/);
    assert.match(render('[a](mailto:x@y.z)'), /<a href="mailto:x@y\.z">a<\/a>/);
    assert.match(render('[a](tel:+123)'), /<a href="tel:\+123">a<\/a>/);
    assert.match(render('[a](/docs/page)'), /<a href="\/docs\/page">a<\/a>/);
    assert.match(render('[a](#section)'), /<a href="#section">a<\/a>/);
    assert.match(render('[a](../img/x.png)'), /<a href="\.\.\/img\/x\.png">a<\/a>/);
  });

  it('drops unsafe image sources but keeps data images', () => {
    assert.equal(render('![alt](javascript:alert%281%29)'), '<p>alt</p>');
    assert.match(
      render('![alt](data:image/png;base64,iVBOR)'),
      /<img src="data:image\/png;base64,iVBOR" alt="alt">/,
    );
    assert.match(render('![alt](img.png)'), /<img src="img\.png" alt="alt">/);
  });

  it('turns two trailing spaces into a line break', () => {
    assert.match(render('a  \nb'), /a<br>/);
  });

  it('leaves raw html untouched by default', () => {
    assert.equal(render('<span>x</span>'), '<p><span>x</span></p>');
  });

  it('escapes raw html when escapeHtml is set', () => {
    assert.equal(render('<span>x</span>', { escapeHtml: true }), '<p>&lt;span&gt;x&lt;/span&gt;</p>');
  });

  it('keeps underscores inside identifiers literal', () => {
    assert.equal(render('file_name_here and a_b_c'), '<p>file_name_here and a_b_c</p>');
    assert.equal(render('a__b__c'), '<p>a__b__c</p>');
  });

  it('does not rewrite link URLs or raw HTML attributes as emphasis', () => {
    assert.equal(render('[x](https://a.b/*foo*)'), '<p><a href="https://a.b/*foo*">x</a></p>');
    assert.equal(render('[x](https://a.b/_foo_)'), '<p><a href="https://a.b/_foo_">x</a></p>');
    assert.equal(render('<a href="a_b_c">x</a>'), '<p><a href="a_b_c">x</a></p>');
  });

  it('supports nested and triple emphasis', () => {
    assert.equal(render('**a *b* c**'), '<p><strong>a <em>b</em> c</strong></p>');
    assert.equal(render('*a **b** c*'), '<p><em>a <strong>b</strong> c</em></p>');
    assert.equal(render('***both***'), '<p><em><strong>both</strong></em></p>');
    assert.equal(render('2 * 3 * 4'), '<p>2 * 3 * 4</p>');
  });

  it('honours backslash escapes', () => {
    assert.equal(render('\\*x\\*'), '<p>*x*</p>');
    assert.equal(render('\\[x\\](y)'), '<p>[x](y)</p>');
    assert.equal(render('\\# h'), '<p># h</p>');
    assert.equal(render('\\- a'), '<p>- a</p>');
  });

  it('drops unsafe URLs obfuscated with leading control characters', () => {
    assert.equal(render('[x](\u0001javascript:alert(1))'), '<p>x</p>');
    assert.equal(render('![x](\u0000javascript:alert(1))'), '<p>x</p>');
  });
});

describe('markdown -> html document mode', () => {
  it('wraps output in a full document', () => {
    const html = render('# Title', { document: true });
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /<meta charset="utf-8">/);
    assert.match(html, /<title>Document<\/title>/);
    assert.match(html, /<body>\n<h1>Title<\/h1>\n<\/body>/);
    assert.match(html, /<\/html>$/);
  });

  it('uses a custom document title and escapes it', () => {
    const html = render('# Title', { document: true, title: 'My <Doc> & Notes' });
    assert.match(html, /<title>My &lt;Doc&gt; &amp; Notes<\/title>/);
  });
});
