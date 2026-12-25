export interface MarkdownToHtmlOptions {
  /** Wrap the output in a full `<!doctype html>` document. Default `false`. */
  document?: boolean;
  /** Document title used when `document` is `true`. Default `Document`. */
  title?: string;
  /** Escape raw HTML found in the source. Default `false`. */
  escapeHtml?: boolean;
}
