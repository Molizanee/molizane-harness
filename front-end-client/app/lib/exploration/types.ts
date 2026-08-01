import type { Node } from "@xyflow/react";
import type { FileCategory } from "./file-type";

export type ExplorationStatus = "idle" | "streaming" | "done";

export type ExplorationSide = "top" | "right" | "bottom" | "left";

export interface ExplorationVersion {
  id: string;
  prompt: string;
  response: string;
}

export type FileStatus = "idle" | "processing" | "done";

export interface ExplorationFile {
  id: string;
  name: string;
  mimeType: string;
  category: FileCategory;
  size: number;
  status: FileStatus;
  summary: string | null;
}

export interface ExplorationData extends Record<string, unknown> {
  versions: ExplorationVersion[];
  currentIndex: number;
  status: ExplorationStatus;
  stale: boolean;
  contextIds: string[];
  files: ExplorationFile[];
  model: string;
  enabledTools: string[];
  enabledSkills: string[];
}

export type ExplorationNodeType = Node<ExplorationData, "exploration">;

export interface FileNodeData extends Record<string, unknown> {
  name: string;
  mimeType: string;
  category: FileCategory;
  size: number;
  /** Mocked AI summary; null while it is still being generated. */
  description: string | null;
}

export type FileNodeType = Node<FileNodeData, "file">;

export type CanvasNode = ExplorationNodeType | FileNodeType;
