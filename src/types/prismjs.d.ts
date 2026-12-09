// prismjs ships no types; only the core entry point is imported directly (see CodeEditor.vue).
declare module 'prismjs/components/prism-core' {
  export type Grammar = Record<string, unknown>;
  export const languages: Record<string, Grammar | undefined>;
  export function highlight(text: string, grammar: Grammar, language: string): string;
}
