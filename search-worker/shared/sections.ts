// The common shape both index builders convert their bodies into: Contentful
// Rich Text (misionessim) and markdown (Historias) both become Section[].

export interface Section {
  /** Nearest heading above this text, or null before the first heading. */
  heading: string | null;
  /** Plain-text paragraphs, in order. */
  paragraphs: string[];
}
