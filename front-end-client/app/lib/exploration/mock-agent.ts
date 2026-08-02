import type { FileCategory } from "./file-type";

export interface ContextEntry {
  prompt: string;
  response: string | null;
}

export interface ContextFile {
  name: string;
  category: FileCategory;
}

const OPENERS = [
  "Building on what we've covered",
  "Picking this thread up",
  "Following the thread so far",
  "Taking the earlier context into account",
];

const BODIES: Array<(prompt: string) => string> = [
  (p) =>
    `"${p}" breaks down into a few angles worth separating: the immediate mechanism, the second-order effect, and the assumption underneath it.`,
  (p) =>
    `on "${p}", the strongest lever is probably the constraint nobody's named yet, worth surfacing before going further.`,
  (p) =>
    `"${p}" reframes cleanly as a smaller question: what changes if the current assumption turns out to be wrong?`,
  (p) =>
    `there are two paths from "${p}": one narrows scope immediately, the other widens it first and cuts later.`,
  (p) =>
    `"${p}" is really two separate concerns stacked together, splitting them usually makes the next step obvious.`,
];

const CLOSERS = [
  "Branch off any side of this box to explore one of these further.",
  "Worth forking this into a separate thread if you want to chase one angle.",
  "This is a good fork point, pull a new exploration from an edge to dig in.",
];

function pick<T>(arr: T[], seed: number): T {
  return arr[((seed % arr.length) + arr.length) % arr.length];
}

function seedFrom(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export async function generateMockResponse(
  prompt: string,
  context: ContextEntry[],
  files: ContextFile[] = [],
): Promise<string> {
  const delay = 500 + Math.random() * 700;
  await new Promise((resolve) => setTimeout(resolve, delay));

  const jitter = Math.floor(Math.random() * OPENERS.length);
  const seed = seedFrom(prompt) + jitter;

  const opener =
    context.length > 0
      ? `${pick(OPENERS, seed)} (${context.length} step${context.length > 1 ? "s" : ""} of context),`
      : "Starting fresh,";
  const body = pick(BODIES, seed + 1)(prompt);
  const closer = pick(CLOSERS, seed + 2);
  const filesNote =
    files.length > 0
      ? ` Also drawing on ${files.length} linked file${files.length > 1 ? "s" : ""}: ${files.map((f) => f.name).join(", ")}.`
      : "";

  return `${opener} ${body} ${closer}${filesNote}`;
}

const FILE_SUMMARY_TEMPLATES: Record<FileCategory, (name: string) => string> = {
  image: (name) =>
    `"${name}" looks like a visual reference, probably a screenshot or diagram, worth citing when explaining layout or flow rather than described in prose.`,
  pdf: (name) =>
    `"${name}" reads as a structured document with distinct sections, better to pull specific claims from it than to paraphrase the whole thing.`,
  document: (name) =>
    `"${name}" is plain-text content, most useful as raw material to quote or restructure rather than summarize away.`,
  code: (name) =>
    `"${name}" is source code, the interesting part is probably the public interface it exposes, not the implementation details.`,
  audio: (name) =>
    `"${name}" is an audio file, the useful signal is likely in a few specific moments rather than the whole recording.`,
  video: (name) =>
    `"${name}" is a video file, worth scrubbing for a handful of key moments rather than treating start to end.`,
  archive: (name) =>
    `"${name}" bundles multiple files together, a real summary only makes sense once it's unpacked.`,
  other: (name) =>
    `"${name}" doesn't map to a known content type, treat it as an opaque reference until read directly.`,
};

export async function generateMockFileSummary(file: ContextFile): Promise<string> {
  const delay = 700 + Math.random() * 900;
  await new Promise((resolve) => setTimeout(resolve, delay));

  const template = FILE_SUMMARY_TEMPLATES[file.category] ?? FILE_SUMMARY_TEMPLATES.other;
  return template(file.name);
}
