export interface PageText {
  page: number;
  text: string;
}

export interface TextChunk {
  idx: number;
  content: string;
  page: number | null;
  section: string | null;
  token_count: number;
}

/** ~4 chars per token is close enough for budgeting. */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

const SECTION_RE =
  /^\s*(?:\d+(?:\.\d+)*\.?\s+)?(abstract|introduction|background|related work|methods?|methodology|materials and methods|experiments?|results?|discussion|conclusions?|limitations|future work|acknowledg(?:e)?ments|references|appendix|supplementary)\b.*$/i;

function detectSection(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 80) return null;
  const m = trimmed.match(SECTION_RE);
  return m ? m[1].replace(/\s+/g, " ").toLowerCase() : null;
}

/**
 * Splits text that is too long for one chunk: on sentence boundaries first, then on word
 * boundaries for any "sentence" that is still too long. PDF extraction often yields long
 * runs with no full stops (tables, reference lists, equations), and without the word-level
 * fallback those became single oversized chunks that blew past the embedding budget.
 */
export function splitOversized(text: string, maxTokens: number): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (estimateTokens(sentence) <= maxTokens) {
      if (sentence) out.push(sentence);
      continue;
    }
    let words: string[] = [];
    let wordTokens = 0;
    for (const word of sentence.split(/\s+/)) {
      const t = estimateTokens(`${word} `);
      if (wordTokens + t > maxTokens && words.length > 0) {
        out.push(words.join(" "));
        words = [];
        wordTokens = 0;
      }
      words.push(word);
      wordTokens += t;
    }
    if (words.length > 0) out.push(words.join(" "));
  }
  return out;
}

/** The last `maxTokens` worth of a piece of text, cut on a word boundary. */
function tailOf(text: string, maxTokens: number): string {
  const words = text.split(/\s+/);
  const kept: string[] = [];
  let tokens = 0;
  for (let i = words.length - 1; i >= 0; i--) {
    const t = estimateTokens(`${words[i]} `);
    if (tokens + t > maxTokens) break;
    kept.unshift(words[i]);
    tokens += t;
  }
  return kept.join(" ");
}

/**
 * Paragraph-aware chunker. Keeps paragraphs intact where possible, tracks the
 * page and the most recent section heading, and overlaps chunks so a fact that
 * straddles a boundary is still retrievable.
 *
 * Invariants (covered by tests): every chunk stays within the token budget, and a
 * chunk is never made of overlap text alone.
 */
export function chunkPages(
  pages: PageText[],
  { targetTokens = 500, overlapTokens = 80 } = {}
): TextChunk[] {
  const chunks: TextChunk[] = [];
  let buf: string[] = [];
  let bufTokens = 0;
  let bufPage: number | null = null;
  let section: string | null = null;
  let idx = 0;
  // True once the buffer holds text beyond the overlap carried from the previous chunk.
  let fresh = false;

  const emit = () => {
    const content = buf.join("\n\n").trim();
    if (fresh && content.length > 40) {
      chunks.push({
        idx: idx++,
        content,
        page: bufPage,
        section,
        token_count: estimateTokens(content),
      });
    }
  };

  const flush = () => {
    emit();
    // Carry the tail of this chunk into the next one for context overlap, capped at
    // overlapTokens so the overlap can never crowd out new text.
    const tail: string[] = [];
    let tailTokens = 0;
    for (let i = buf.length - 1; i >= 0 && tailTokens < overlapTokens; i--) {
      const room = overlapTokens - tailTokens;
      const piece = estimateTokens(buf[i]) <= room ? buf[i] : tailOf(buf[i], room);
      if (!piece) break;
      tail.unshift(piece);
      tailTokens += estimateTokens(piece);
    }
    buf = tail;
    bufTokens = tailTokens;
    fresh = false;
  };

  const add = (text: string, page: number) => {
    // +1 covers the paragraph separator this piece adds when the chunk is joined.
    const tokens = estimateTokens(text) + (buf.length > 0 ? 1 : 0);
    if (bufTokens + tokens > targetTokens) {
      if (fresh) flush();
      // Still no room: drop the carried overlap rather than exceed the budget.
      if (bufTokens + tokens > targetTokens) {
        buf = [];
        bufTokens = 0;
      }
    }
    if (bufPage === null || !fresh) bufPage = page;
    buf.push(text);
    bufTokens += tokens;
    fresh = true;
  };

  for (const { page, text } of pages) {
    const paragraphs = text
      .replace(/\r/g, "")
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
      .filter(Boolean);

    for (const para of paragraphs) {
      const heading = detectSection(para);
      if (heading) {
        if (fresh) flush();
        section = heading;
      }

      // An oversized paragraph is split on sentence, then word, boundaries.
      const pieces = estimateTokens(para) > targetTokens ? splitOversized(para, targetTokens) : [para];
      for (const piece of pieces) add(piece, page);
    }
  }

  emit();
  return chunks;
}
