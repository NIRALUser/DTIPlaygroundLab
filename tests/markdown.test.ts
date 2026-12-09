// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderMarkdown, slugify } from 'src/utils/markdown';

const dom = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('renderMarkdown: GitHub-like features', () => {
  it('renders empty input as empty string', () => {
    expect(renderMarkdown('')).toBe('');
    expect(renderMarkdown(null)).toBe('');
    expect(renderMarkdown(undefined)).toBe('');
  });

  it('renders headings with GitHub-style, deduplicated ids', () => {
    const d = dom(renderMarkdown('# Get Started!\n\n## Get Started!\n\n### `dmriprep` options'));
    const hs = Array.from(d.querySelectorAll('h1, h2, h3'));
    expect(hs.map((h) => h.id)).toEqual(['get-started', 'get-started-1', 'dmriprep-options']);
    expect(slugify('Install & Run (Linux)')).toBe('install--run-linux');
  });

  it('renders tables with alignment', () => {
    const d = dom(renderMarkdown('| a | b |\n|:--|--:|\n| 1 | 2 |'));
    expect(d.querySelectorAll('table th')).toHaveLength(2);
    expect(d.querySelector('td:last-child')!.getAttribute('style')).toBe('text-align: right');
  });

  it('renders fenced code blocks with the language class, escaped', () => {
    const d = dom(renderMarkdown('```python\nif a < b:\n    print("<b>")\n```'));
    const code = d.querySelector('pre > code')!;
    expect(code.className).toBe('language-python');
    expect(code.textContent).toBe('if a < b:\n    print("<b>")\n');
    expect(d.querySelector('b')).toBeNull();
  });

  it('supports strikethrough, autolinks, line breaks and task lists', () => {
    const d = dom(renderMarkdown('~~old~~ see https://example.org\nnext line\n\n- [x] done\n- [ ] todo'));
    expect(d.querySelector('s')!.textContent).toBe('old');
    expect(d.querySelector('a')!.getAttribute('href')).toBe('https://example.org');
    expect(d.querySelector('p')!.innerHTML).toContain('<br>');
    const boxes = Array.from(d.querySelectorAll('li input')) as HTMLInputElement[];
    expect(boxes.map((b) => [b.type, b.checked, b.disabled])).toEqual([['checkbox', true, true], ['checkbox', false, true]]);
    expect(d.querySelector('li')!.textContent!.trim()).toBe('done');
  });

  it('keeps safe inline HTML', () => {
    const d = dom(renderMarkdown('<details><summary>More</summary>\n\n*text*\n\n</details>'));
    expect(d.querySelector('details summary')!.textContent).toBe('More');
    expect(d.querySelector('details em')!.textContent).toBe('text');
  });
});

describe('renderMarkdown: sanitizing', () => {
  it('drops script/style/iframe elements with their content', () => {
    const html = renderMarkdown('hi\n\n<script>alert(1)</script>\n\n<iframe src="https://x"></iframe><style>body{}</style>');
    expect(html).not.toMatch(/script|alert|iframe|style>/i);
    expect(dom(html).textContent).toContain('hi');
  });

  it('strips on* event handler attributes', () => {
    const d = dom(renderMarkdown('<img src="x.png" onerror="alert(1)"> <a href="https://a.b" onclick="x()">a</a>\n\n<div onmouseover="x()">d</div>'));
    expect(d.innerHTML).not.toMatch(/onerror|onclick|onmouseover|alert/);
    expect(d.querySelector('img')!.getAttribute('src')).toBe('x.png');
  });

  it('removes javascript:/vbscript:/data: links in markdown and HTML', () => {
    const d = dom(renderMarkdown([
      '[md](javascript:alert(1))',
      '<a href="javascript:alert(1)">h1</a>',
      '<a href=" JaVa&#x09;Script:alert(1)">h2</a>',
      '<a href="vbscript:msgbox(1)">h3</a>',
      '<a href="data:text/html,<script>alert(1)</script>">h4</a>',
      '[ok](https://example.org) [rel](docs/README.md) [frag](#get-started)',
    ].join('\n\n')));
    const hrefs = Array.from(d.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs.filter((h) => h && !/^(https:|docs\/|#)/.test(h))).toEqual([]);
    expect(hrefs).toContain('https://example.org');
    expect(hrefs).toContain('docs/README.md');
    expect(hrefs).toContain('#get-started');
    // markdown-it refuses the unsafe markdown link (left as text); the HTML anchors lose their href
    expect(Array.from(d.querySelectorAll('a')).map((a) => a.textContent)).not.toContain('md');
    expect(Array.from(d.querySelectorAll('[href]')).some((a) => /script|data:/i.test(a.getAttribute('href')!))).toBe(false);
  });

  it('adds rel=noopener to links with a target', () => {
    const d = dom(renderMarkdown('<a href="https://a.b" target="_blank">x</a>'));
    expect(d.querySelector('a')!.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
