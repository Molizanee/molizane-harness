export interface ModelOption {
  id: string;
  label: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  { id: "claude-fable-5", label: "Claude Fable 5" },
  { id: "gpt-5.6-sol", label: "GPT-5.6 Sol" },
];

export const DEFAULT_MODEL_ID = MODEL_OPTIONS[0].id;

export interface ToolOption {
  id: string;
  label: string;
}

export const TOOL_OPTIONS: ToolOption[] = [
  { id: "web-search", label: "Web Search" },
  { id: "file-reader", label: "File Reader" },
  { id: "code-exec", label: "Code Execution" },
  { id: "memory", label: "Long-term Memory" },
];

export interface SkillOption {
  id: string;
  label: string;
}

export const SKILL_OPTIONS: SkillOption[] = [
  { id: "deep-research", label: "Deep Research" },
  { id: "summarize", label: "Summarize" },
  { id: "data-viz", label: "Data Viz" },
  { id: "code-review", label: "Code Review" },
];

export const DEFAULT_TOOL_IDS = TOOL_OPTIONS.map((t) => t.id);
export const DEFAULT_SKILL_IDS = SKILL_OPTIONS.map((s) => s.id);
