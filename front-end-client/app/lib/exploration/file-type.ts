import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileText,
  FileVideo,
} from "lucide-react";

export type FileCategory =
  | "image"
  | "pdf"
  | "document"
  | "code"
  | "audio"
  | "video"
  | "archive"
  | "other";

const CODE_EXTENSIONS = new Set([
  "js", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "java", "c", "cpp",
  "json", "yaml", "yml", "sh", "sql",
]);

const ARCHIVE_EXTENSIONS = new Set(["zip", "tar", "gz", "rar", "7z"]);

export function categorizeFile(file: { name: string; type: string }): FileCategory {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (file.type.startsWith("image/")) return "image";
  if (file.type === "application/pdf" || ext === "pdf") return "pdf";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  if (ARCHIVE_EXTENSIONS.has(ext)) return "archive";
  if (CODE_EXTENSIONS.has(ext)) return "code";
  if (file.type.startsWith("text/") || ext === "md" || ext === "txt") return "document";
  return "other";
}

export const FILE_CATEGORY_ICON = {
  image: FileImage,
  pdf: FileText,
  document: FileText,
  code: FileCode,
  audio: FileAudio,
  video: FileVideo,
  archive: FileArchive,
  other: FileIcon,
} as const;

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
