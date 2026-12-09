// Markdown -> sanitized HTML for <MarkdownView> (Docs page, Module Editor preview).
//
// Mirrors the features of the former showdown "github" flavor: raw HTML (sanitized afterwards),
// tables, strikethrough, fenced code blocks, autolinked URLs, single newlines as <br>, task lists
// and GitHub-style heading ids (so in-document "#section" links keep working).
import MarkdownIt from 'markdown-it';
import type { StateCore } from 'markdown-it';
import { sanitizeHtml } from 'src/utils/sanitize';

// GitHub-compatible heading slug: lowercase, drop punctuation, spaces -> '-'.
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

// Adds id="slug" to headings, deduplicated with -1, -2, ... like GitHub.
function headingIds(state: StateCore) {
  const seen = new Map<string, number>();
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'heading_open') continue;
    const inline = tokens[i + 1];
    const text = (inline?.children ?? [])
      .filter((t) => t.type === 'text' || t.type === 'code_inline')
      .map((t) => t.content)
      .join('');
    const base = slugify(text);
    if (!base) continue;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    tokens[i].attrSet('id', n ? `${base}-${n}` : base);
  }
}

// "- [ ] item" / "- [x] item" -> disabled checkbox, like GitHub task lists.
function taskLists(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 2; i < tokens.length; i++) {
    const inline = tokens[i];
    if (inline.type !== 'inline' || tokens[i - 1].type !== 'paragraph_open' || tokens[i - 2].type !== 'list_item_open') continue;
    const first = inline.children?.[0];
    if (!first || first.type !== 'text') continue;
    const m = /^\[([ xX])\]\s/.exec(first.content);
    if (!m) continue;
    first.content = first.content.slice(m[0].length);
    const box = new state.Token('html_inline', '', 0);
    box.content = `<input type="checkbox" disabled${m[1] === ' ' ? '' : ' checked'}> `;
    inline.children!.unshift(box);
    tokens[i - 2].attrJoin('class', 'task-list-item');
  }
}

const md = new MarkdownIt({
  html: true, // raw HTML in READMEs is allowed; sanitizeHtml() filters it
  linkify: true,
  breaks: true,
});
md.core.ruler.push('heading_ids', headingIds);
md.core.ruler.push('task_lists', taskLists);

export function renderMarkdown(source: string | null | undefined): string {
  if (!source) return '';
  return sanitizeHtml(md.render(source));
}
