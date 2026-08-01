import { nanoid } from "nanoid";
import {
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import { create } from "zustand";
import { DEFAULT_MODEL_ID, DEFAULT_SKILL_IDS, DEFAULT_TOOL_IDS } from "./agent-config";
import { categorizeFile } from "./file-type";
import { generateMockFileSummary, generateMockResponse } from "./mock-agent";
import type {
  CanvasNode,
  ExplorationData,
  ExplorationFile,
  ExplorationNodeType,
  ExplorationSide,
  ExplorationVersion,
  FileNodeType,
} from "./types";

const ROOT_ID = "root";

const FILE_NODE_WIDTH = 220;
const FILE_NODE_HEIGHT = 64;
const CHAT_NODE_WIDTH = 400;
const CHAT_NODE_HEIGHT_ESTIMATE = 96;

const OPPOSITE_SIDE: Record<ExplorationSide, ExplorationSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

export function isExplorationNode(node: CanvasNode): node is ExplorationNodeType {
  return node.type === "exploration";
}

export function isFileNode(node: CanvasNode): node is FileNodeType {
  return node.type === "file";
}

function createNode(
  id: string,
  position: { x: number; y: number },
  contextIds: string[] = [],
): ExplorationNodeType {
  return {
    id,
    type: "exploration",
    position,
    data: {
      versions: [],
      currentIndex: -1,
      status: "idle",
      stale: false,
      contextIds,
      files: [],
      model: DEFAULT_MODEL_ID,
      enabledTools: [...DEFAULT_TOOL_IDS],
      enabledSkills: [...DEFAULT_SKILL_IDS],
    },
  };
}

function nodeCenter(node: CanvasNode): { x: number; y: number } {
  const width =
    node.measured?.width ?? (node.type === "file" ? FILE_NODE_WIDTH : CHAT_NODE_WIDTH);
  const height =
    node.measured?.height ?? (node.type === "file" ? FILE_NODE_HEIGHT : CHAT_NODE_HEIGHT_ESTIMATE);
  return { x: node.position.x + width / 2, y: node.position.y + height / 2 };
}

// The side of `target` that faces `source`, so edges bind to the nearest edge
// of the box the way Excalidraw arrows do.
function facingSide(source: CanvasNode, target: CanvasNode): ExplorationSide {
  const sc = nodeCenter(source);
  const tc = nodeCenter(target);
  const dx = sc.x - tc.x;
  const dy = sc.y - tc.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "bottom" : "top";
}

function descendantIds(nodeId: string, edges: Edge[]): string[] {
  const result: string[] = [];
  const queue = [nodeId];

  while (queue.length > 0) {
    const current = queue.shift() as string;
    const children = edges.filter((e) => e.source === current).map((e) => e.target);
    for (const child of children) {
      if (!result.includes(child)) {
        result.push(child);
        queue.push(child);
      }
    }
  }

  return result;
}

interface ExplorationState {
  nodes: CanvasNode[];
  edges: Edge[];
  onNodesChange: (changes: NodeChange<CanvasNode>[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  hasParent: (id: string) => boolean;
  setCurrentIndex: (id: string, index: number) => void;
  submit: (id: string, prompt: string) => Promise<void>;
  spawnChild: (
    parentId: string,
    side: ExplorationSide,
    position: { x: number; y: number },
  ) => string;
  addFileNodes: (files: File[], position: { x: number; y: number }) => void;
  isValidConnection: (connection: Edge | Connection) => boolean;
  connectNodes: (connection: Connection) => void;
  attachFiles: (id: string, files: File[]) => void;
  removeFile: (id: string, fileId: string) => void;
  processFile: (id: string, fileId: string) => Promise<void>;
  setModel: (id: string, modelId: string) => void;
  toggleTool: (id: string, toolId: string) => void;
  toggleSkill: (id: string, skillId: string) => void;
}

export const useExplorationStore = create<ExplorationState>((set, get) => ({
  nodes: [createNode(ROOT_ID, { x: 0, y: 0 })],
  edges: [],

  onNodesChange: (changes) => set({ nodes: applyNodeChanges(changes, get().nodes) }),
  onEdgesChange: (changes) => set({ edges: applyEdgeChanges(changes, get().edges) }),

  hasParent: (id) => get().edges.some((e) => e.target === id),

  setCurrentIndex: (id, index) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n)
          ? { ...n, data: { ...n.data, currentIndex: index } }
          : n,
      ),
    }),

  submit: async (id, prompt) => {
    const trimmed = prompt.trim();
    const node = get().nodes.find((n) => n.id === id);
    if (!node || !isExplorationNode(node) || !trimmed || node.data.status === "streaming") return;

    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n)
          ? { ...n, data: { ...n.data, status: "streaming" } }
          : n,
      ),
    });

    const contextEntries = node.data.contextIds.map((cid) => {
      const ancestor = get().nodes.find((n) => n.id === cid);
      const latest =
        ancestor && isExplorationNode(ancestor)
          ? ancestor.data.versions[ancestor.data.currentIndex]
          : undefined;
      return { prompt: latest?.prompt ?? "", response: latest?.response ?? null };
    });

    const scopeIds = [id, ...node.data.contextIds];

    const attachedFiles = scopeIds
      .flatMap((cid) => {
        const scoped = get().nodes.find((n) => n.id === cid);
        return scoped && isExplorationNode(scoped) ? scoped.data.files : [];
      })
      .filter((f) => f.status === "done")
      .map((f) => ({ name: f.name, category: f.category }));

    const seenFileNodes = new Set<string>();
    const linkedFiles = get()
      .edges.filter((e) => scopeIds.includes(e.target))
      .map((e) => get().nodes.find((n) => n.id === e.source))
      .filter((n): n is FileNodeType => Boolean(n && isFileNode(n)))
      .filter((n) => (seenFileNodes.has(n.id) ? false : (seenFileNodes.add(n.id), true)))
      .map((n) => ({ name: n.data.name, category: n.data.category }));

    const response = await generateMockResponse(trimmed, contextEntries, [
      ...attachedFiles,
      ...linkedFiles,
    ]);
    const stale = descendantIds(id, get().edges);

    set({
      nodes: get().nodes.map((n) => {
        if (!isExplorationNode(n)) return n;
        if (n.id === id) {
          const versions: ExplorationVersion[] = [
            ...n.data.versions,
            { id: nanoid(6), prompt: trimmed, response },
          ];
          const data: ExplorationData = {
            ...n.data,
            versions,
            currentIndex: versions.length - 1,
            status: "done",
            stale: false,
          };
          return { ...n, data };
        }
        if (stale.includes(n.id)) {
          return { ...n, data: { ...n.data, stale: true } };
        }
        return n;
      }),
    });
  },

  spawnChild: (parentId, side, position) => {
    const parent = get().nodes.find((n) => n.id === parentId);
    const contextIds =
      parent && isExplorationNode(parent) ? [...parent.data.contextIds, parentId] : [];
    const id = nanoid(8);
    const newNode = createNode(id, position, contextIds);
    const edge = {
      id: `e-${parentId}-${id}`,
      source: parentId,
      target: id,
      sourceHandle: `source-${side}`,
      targetHandle: `target-${OPPOSITE_SIDE[side]}`,
      pathOptions: { borderRadius: 24 },
    } as Edge;

    set({ nodes: [...get().nodes, newNode], edges: [...get().edges, edge] });
    return id;
  },

  addFileNodes: (files, position) => {
    const newNodes: FileNodeType[] = files.map((f, i) => ({
      id: nanoid(8),
      type: "file",
      position: {
        x: position.x - FILE_NODE_WIDTH / 2,
        y: position.y - FILE_NODE_HEIGHT / 2 + i * (FILE_NODE_HEIGHT + 16),
      },
      data: {
        name: f.name,
        mimeType: f.type || "application/octet-stream",
        category: categorizeFile(f),
        size: f.size,
        description: null,
      },
    }));

    set({ nodes: [...get().nodes, ...newNodes] });

    for (const node of newNodes) {
      void generateMockFileSummary({ name: node.data.name, category: node.data.category }).then(
        (description) =>
          set({
            nodes: get().nodes.map((n) =>
              n.id === node.id && isFileNode(n) ? { ...n, data: { ...n.data, description } } : n,
            ),
          }),
      );
    }
  },

  isValidConnection: (connection) => {
    const { source, target } = connection;
    if (!source || !target || source === target) return false;

    const { nodes, edges } = get();
    const sourceNode = nodes.find((n) => n.id === source);
    const targetNode = nodes.find((n) => n.id === target);
    if (!sourceNode || !targetNode) return false;

    // Files only feed into chatboxes, never the other way around.
    if (!isExplorationNode(targetNode)) return false;

    if (edges.some((e) => e.source === source && e.target === target)) return false;

    // Reject connections that would close a loop.
    if (descendantIds(target, edges).includes(source)) return false;

    return true;
  },

  connectNodes: (connection) => {
    const { source, target, sourceHandle, targetHandle } = connection;
    if (!get().isValidConnection(connection)) return;

    const sourceNode = get().nodes.find((n) => n.id === source);
    const targetNode = get().nodes.find((n) => n.id === target);
    if (!sourceNode || !targetNode || !isExplorationNode(targetNode)) return;

    // Drops on the whole-box overlay bind to the side facing the source.
    const resolvedTargetHandle =
      !targetHandle || targetHandle === "target-overlay"
        ? `target-${facingSide(sourceNode, targetNode)}`
        : targetHandle;

    const edge = {
      id: `e-${source}-${target}-${nanoid(4)}`,
      source,
      target,
      sourceHandle,
      targetHandle: resolvedTargetHandle,
      pathOptions: { borderRadius: 24 },
    } as Edge;

    const contextAdditions = isExplorationNode(sourceNode)
      ? [...sourceNode.data.contextIds, sourceNode.id].filter(
          (cid) => cid !== target && !targetNode.data.contextIds.includes(cid),
        )
      : [];

    set({
      edges: [...get().edges, edge],
      nodes: get().nodes.map((n) => {
        if (n.id !== target || !isExplorationNode(n)) return n;
        return {
          ...n,
          data: {
            ...n.data,
            contextIds: [...n.data.contextIds, ...contextAdditions],
            // Existing answers were produced without the new context.
            stale: n.data.versions.length > 0 ? true : n.data.stale,
          },
        };
      }),
    });
  },

  attachFiles: (id, files) => {
    const entries: ExplorationFile[] = files.map((f) => ({
      id: nanoid(6),
      name: f.name,
      mimeType: f.type || "application/octet-stream",
      category: categorizeFile(f),
      size: f.size,
      status: "idle",
      summary: null,
    }));

    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n)
          ? { ...n, data: { ...n.data, files: [...n.data.files, ...entries] } }
          : n,
      ),
    });
  },

  removeFile: (id, fileId) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n)
          ? { ...n, data: { ...n.data, files: n.data.files.filter((f) => f.id !== fileId) } }
          : n,
      ),
    }),

  processFile: async (id, fileId) => {
    const node = get().nodes.find((n) => n.id === id);
    if (!node || !isExplorationNode(node)) return;
    const file = node.data.files.find((f) => f.id === fileId);
    if (!file || file.status !== "idle") return;

    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n)
          ? {
              ...n,
              data: {
                ...n.data,
                files: n.data.files.map((f) =>
                  f.id === fileId ? { ...f, status: "processing" as const } : f,
                ),
              },
            }
          : n,
      ),
    });

    const summary = await generateMockFileSummary({ name: file.name, category: file.category });

    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n)
          ? {
              ...n,
              data: {
                ...n.data,
                files: n.data.files.map((f) =>
                  f.id === fileId ? { ...f, status: "done" as const, summary } : f,
                ),
              },
            }
          : n,
      ),
    });
  },

  setModel: (id, modelId) =>
    set({
      nodes: get().nodes.map((n) =>
        n.id === id && isExplorationNode(n) ? { ...n, data: { ...n.data, model: modelId } } : n,
      ),
    }),

  toggleTool: (id, toolId) =>
    set({
      nodes: get().nodes.map((n) => {
        if (n.id !== id || !isExplorationNode(n)) return n;
        const enabledTools = n.data.enabledTools.includes(toolId)
          ? n.data.enabledTools.filter((t) => t !== toolId)
          : [...n.data.enabledTools, toolId];
        return { ...n, data: { ...n.data, enabledTools } };
      }),
    }),

  toggleSkill: (id, skillId) =>
    set({
      nodes: get().nodes.map((n) => {
        if (n.id !== id || !isExplorationNode(n)) return n;
        const enabledSkills = n.data.enabledSkills.includes(skillId)
          ? n.data.enabledSkills.filter((s) => s !== skillId)
          : [...n.data.enabledSkills, skillId];
        return { ...n, data: { ...n.data, enabledSkills } };
      }),
    }),
}));
