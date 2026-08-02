import { nanoid } from "nanoid";
import {
  applyEdgeChanges,
  applyNodeChanges,
  reconnectEdge,
  type Connection,
  type Edge,
  type EdgeChange,
  type EdgeRemoveChange,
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

export const ROOT_ID = "root";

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
    // The start of the graph can't be deleted, not even via keyboard.
    deletable: id !== ROOT_ID,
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

function nodeSize(node: CanvasNode): { width: number; height: number } {
  return {
    width: node.measured?.width ?? (node.type === "file" ? FILE_NODE_WIDTH : CHAT_NODE_WIDTH),
    height:
      node.measured?.height ?? (node.type === "file" ? FILE_NODE_HEIGHT : CHAT_NODE_HEIGHT_ESTIMATE),
  };
}

function nodeCenter(node: CanvasNode): { x: number; y: number } {
  const { width, height } = nodeSize(node);
  return { x: node.position.x + width / 2, y: node.position.y + height / 2 };
}

// Excalidraw's heading test: which side of `node` faces `point`, with the
// offsets normalized by the box dimensions so wide cards don't over-pick
// left/right.
function sideTowardPoint(node: CanvasNode, point: { x: number; y: number }): ExplorationSide {
  const center = nodeCenter(node);
  const { width, height } = nodeSize(node);
  const dx = (point.x - center.x) / width;
  const dy = (point.y - center.y) / height;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "bottom" : "top";
}

// Whole-box overlay drops carry no side; resolve them to the side facing the
// drop pointer (or the opposite node when no pointer is available). Only the
// loose end of a drag can be an overlay, so the other end keeps its handle.
function resolveHandles(
  connection: Connection,
  sourceNode: CanvasNode,
  targetNode: CanvasNode,
  dropPoint?: { x: number; y: number },
): { sourceHandle: string; targetHandle: string } {
  const sourceHandle =
    !connection.sourceHandle || connection.sourceHandle === "source-overlay"
      ? `source-${sideTowardPoint(sourceNode, dropPoint ?? nodeCenter(targetNode))}`
      : connection.sourceHandle;
  const targetHandle =
    !connection.targetHandle || connection.targetHandle === "target-overlay"
      ? `target-${sideTowardPoint(targetNode, dropPoint ?? nodeCenter(sourceNode))}`
      : connection.targetHandle;
  return { sourceHandle, targetHandle };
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
  /** Edge whose endpoint is currently being dragged, excluded from validation. */
  reconnectingEdgeId: string | null;
  /** Edge under the mouse; side buttons on its nodes dodge out of the way. */
  hoveredEdgeId: string | null;
  setHoveredEdge: (edgeId: string | null) => void;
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
  connectNodes: (connection: Connection, dropPoint?: { x: number; y: number }) => void;
  beginReconnect: (edgeId: string) => void;
  endReconnect: () => void;
  applyReconnect: (
    oldEdge: Edge,
    connection: Connection,
    dropPoint?: { x: number; y: number },
  ) => void;
  deleteEdge: (edgeId: string) => void;
  deleteNode: (id: string) => void;
  attachFiles: (id: string, files: File[]) => void;
  removeFile: (id: string, fileId: string) => void;
  processFile: (id: string, fileId: string) => Promise<void>;
  setModel: (id: string, modelId: string) => void;
  toggleTool: (id: string, toolId: string) => void;
  toggleSkill: (id: string, skillId: string) => void;
}

export const useExplorationStore = create<ExplorationState>((set, get) => {
  // Recompute contextIds for the given nodes and everything downstream of
  // them after an edge was added, removed, or re-linked. A node inherits
  // [...parent.contextIds, parent.id] from each exploration parent.
  function resyncContext(rootIds: string[]) {
    const { edges, nodes } = get();
    const affected = new Set<string>(rootIds);
    for (const id of rootIds) {
      for (const descendant of descendantIds(id, edges)) affected.add(descendant);
    }

    const byId = new Map(nodes.map((n) => [n.id, n] as const));
    const pending = new Set(
      [...affected].filter((id) => {
        const node = byId.get(id);
        return node !== undefined && isExplorationNode(node);
      }),
    );
    const updated = new Map<string, ExplorationNodeType>();

    // Process in dependency order: a node is ready once none of its parents
    // are still waiting. The graph is a DAG (cycles are rejected), so this
    // always drains; the progress check is a safety net.
    while (pending.size > 0) {
      let progressed = false;
      for (const id of pending) {
        const parentIds = edges.filter((e) => e.target === id).map((e) => e.source);
        if (parentIds.some((pid) => pid !== id && pending.has(pid))) continue;

        const contextIds: string[] = [];
        for (const pid of parentIds) {
          const parent = updated.get(pid) ?? byId.get(pid);
          if (!parent || !isExplorationNode(parent)) continue;
          for (const cid of [...parent.data.contextIds, parent.id]) {
            if (cid !== id && !contextIds.includes(cid)) contextIds.push(cid);
          }
        }

        const node = byId.get(id);
        if (node && isExplorationNode(node)) {
          const unchanged =
            contextIds.length === node.data.contextIds.length &&
            contextIds.every((cid) => node.data.contextIds.includes(cid));
          if (!unchanged) {
            updated.set(id, {
              ...node,
              data: {
                ...node.data,
                contextIds,
                // Existing answers were produced with the old context.
                stale: node.data.versions.length > 0 ? true : node.data.stale,
              },
            });
          }
        }

        pending.delete(id);
        progressed = true;
      }
      if (!progressed) break;
    }

    if (updated.size === 0) return;
    set({ nodes: get().nodes.map((n) => updated.get(n.id) ?? n) });
  }

  // Linked file nodes never appear in contextIds, so context resync alone
  // can't flag targets whose file link changed; mark them stale explicitly.
  function markStaleIfAnswered(ids: string[]) {
    if (ids.length === 0) return;
    set({
      nodes: get().nodes.map((n) =>
        ids.includes(n.id) && isExplorationNode(n) && n.data.versions.length > 0
          ? { ...n, data: { ...n.data, stale: true } }
          : n,
      ),
    });
  }

  return {
  nodes: [createNode(ROOT_ID, { x: 0, y: 0 })],
  edges: [],
  reconnectingEdgeId: null,
  hoveredEdgeId: null,

  setHoveredEdge: (edgeId) => {
    if (get().hoveredEdgeId !== edgeId) set({ hoveredEdgeId: edgeId });
  },

  onNodesChange: (changes) => set({ nodes: applyNodeChanges(changes, get().nodes) }),

  onEdgesChange: (changes) => {
    const edges = get().edges;
    const removed = changes
      .filter((change): change is EdgeRemoveChange => change.type === "remove")
      .map((change) => edges.find((e) => e.id === change.id))
      .filter((e): e is Edge => e !== undefined);

    set({ edges: applyEdgeChanges(changes, edges) });

    if (removed.length > 0) {
      resyncContext(removed.map((e) => e.target));
      const { nodes } = get();
      markStaleIfAnswered(
        removed
          .filter((e) => {
            const sourceNode = nodes.find((n) => n.id === e.source);
            return sourceNode !== undefined && isFileNode(sourceNode);
          })
          .map((e) => e.target),
      );
    }
  },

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

    const { nodes, edges, reconnectingEdgeId } = get();
    // The edge being reconnected must not count against duplicate/cycle
    // checks, or its endpoint could never be dropped back or moved to a
    // different side of the same pair.
    const graph = reconnectingEdgeId ? edges.filter((e) => e.id !== reconnectingEdgeId) : edges;
    const sourceNode = nodes.find((n) => n.id === source);
    const targetNode = nodes.find((n) => n.id === target);
    if (!sourceNode || !targetNode) return false;

    // Files only feed into chatboxes, never the other way around.
    if (!isExplorationNode(targetNode)) return false;

    if (graph.some((e) => e.source === source && e.target === target)) return false;

    // Reject connections that would close a loop.
    if (descendantIds(target, graph).includes(source)) return false;

    return true;
  },

  connectNodes: (connection, dropPoint) => {
    const { source, target } = connection;
    if (!get().isValidConnection(connection)) return;

    const sourceNode = get().nodes.find((n) => n.id === source);
    const targetNode = get().nodes.find((n) => n.id === target);
    if (!sourceNode || !targetNode || !isExplorationNode(targetNode)) return;

    const handles = resolveHandles(connection, sourceNode, targetNode, dropPoint);
    const edge = {
      id: `e-${source}-${target}-${nanoid(4)}`,
      source,
      target,
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      pathOptions: { borderRadius: 24 },
    } as Edge;

    set({ edges: [...get().edges, edge] });
    resyncContext([target]);
    if (isFileNode(sourceNode)) markStaleIfAnswered([target]);
  },

  beginReconnect: (edgeId) => set({ reconnectingEdgeId: edgeId }),

  endReconnect: () => set({ reconnectingEdgeId: null }),

  applyReconnect: (oldEdge, connection, dropPoint) => {
    if (!get().isValidConnection(connection)) return;

    const { nodes } = get();
    const sourceNode = nodes.find((n) => n.id === connection.source);
    const targetNode = nodes.find((n) => n.id === connection.target);
    if (!sourceNode || !targetNode) return;

    const handles = resolveHandles(connection, sourceNode, targetNode, dropPoint);
    set({
      edges: reconnectEdge(oldEdge, { ...connection, ...handles }, get().edges, {
        // Keep the id so selection survives; edge ids are opaque.
        shouldReplaceId: false,
      }),
    });

    resyncContext([oldEdge.target, connection.target]);

    const oldSourceNode = nodes.find((n) => n.id === oldEdge.source);
    markStaleIfAnswered([
      ...(oldSourceNode && isFileNode(oldSourceNode) ? [oldEdge.target] : []),
      ...(isFileNode(sourceNode) ? [connection.target] : []),
    ]);
  },

  deleteEdge: (edgeId) => {
    const edge = get().edges.find((e) => e.id === edgeId);
    if (!edge) return;

    set({ edges: get().edges.filter((e) => e.id !== edgeId) });
    resyncContext([edge.target]);

    const sourceNode = get().nodes.find((n) => n.id === edge.source);
    if (sourceNode && isFileNode(sourceNode)) markStaleIfAnswered([edge.target]);
  },

  deleteNode: (id) => {
    // The start of the graph can't be deleted.
    if (id === ROOT_ID) return;
    const { nodes, edges } = get();
    if (!nodes.some((n) => n.id === id)) return;

    const downstream = edges.filter((e) => e.source === id).map((e) => e.target);
    set({
      nodes: nodes.filter((n) => n.id !== id),
      edges: edges.filter((e) => e.source !== id && e.target !== id),
    });
    resyncContext(downstream);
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
  };
});
