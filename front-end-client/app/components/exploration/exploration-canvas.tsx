import { useCallback, useEffect, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionLineType,
  Controls,
  MarkerType,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type FinalConnectionState,
  type HandleType,
  type OnConnect,
  type OnConnectEnd,
  type OnReconnect,
} from "@xyflow/react";
import { CalendarDays, Upload } from "lucide-react";
import "@xyflow/react/dist/style.css";
import logo from "~/assets/molizane.png";
import { Calendar } from "~/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { useExplorationStore } from "~/lib/exploration/store";
import type { ExplorationSide } from "~/lib/exploration/types";
import { cn } from "~/lib/utils";
import { ExplorationEdge } from "./exploration-edge";
import { ExplorationNode } from "./exploration-node";
import { FileNode } from "./file-node";

const nodeTypes = { exploration: ExplorationNode, file: FileNode };
const edgeTypes = { exploration: ExplorationEdge };

const NODE_WIDTH = 400;
const NODE_HEIGHT_ESTIMATE = 96;

const GLASS_PILL =
  "rounded-full border border-gray-300/60 bg-white/60 backdrop-blur-md dark:border-gray-300/20 dark:bg-white/10";

const UPLOAD_ACCEPT = [
  "image/*",
  ".txt",
  ".md",
  ".markdown",
  ".pdf",
  ".docx",
  ".xlsx",
  ".mp3",
  // Coding file types
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".py",
  ".java",
  ".c",
  ".h",
  ".cpp",
  ".hpp",
  ".cc",
  ".cs",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".swift",
  ".kt",
  ".kts",
  ".scala",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".sql",
  ".html",
  ".css",
  ".scss",
  ".less",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".xml",
  ".vue",
  ".svelte",
  ".astro",
  ".dart",
  ".r",
  ".lua",
  ".pl",
  ".ex",
  ".exs",
  ".erl",
  ".hs",
  ".clj",
  ".ml",
  ".zig",
  ".dockerfile",
  ".graphql",
  ".proto",
].join(",");

function Canvas() {
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const dateLabel = selectedDate.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const nodes = useExplorationStore((s) => s.nodes);
  const edges = useExplorationStore((s) => s.edges);
  const onNodesChange = useExplorationStore((s) => s.onNodesChange);
  const onEdgesChange = useExplorationStore((s) => s.onEdgesChange);
  const spawnChild = useExplorationStore((s) => s.spawnChild);
  const addFileNodes = useExplorationStore((s) => s.addFileNodes);
  const connectNodes = useExplorationStore((s) => s.connectNodes);
  const isValidConnection = useExplorationStore((s) => s.isValidConnection);
  const beginReconnect = useExplorationStore((s) => s.beginReconnect);
  const endReconnect = useExplorationStore((s) => s.endReconnect);
  const applyReconnect = useExplorationStore((s) => s.applyReconnect);
  const deleteEdge = useExplorationStore((s) => s.deleteEdge);
  const setHoveredEdge = useExplorationStore((s) => s.setHoveredEdge);
  const { screenToFlowPosition } = useReactFlow();

  const onEdgeMouseEnter = useCallback(
    (_event: React.MouseEvent, edge: Edge) => setHoveredEdge(edge.id),
    [setHoveredEdge],
  );
  const onEdgeMouseLeave = useCallback(() => setHoveredEdge(null), [setHoveredEdge]);

  // Where connections and reconnections get dropped; React Flow's callbacks
  // don't expose the pointer in flow coordinates, so track it ourselves to
  // resolve overlay drops to the side facing the pointer.
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const track = (event: PointerEvent) => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointermove", track);
    window.addEventListener("pointerdown", track);
    return () => {
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerdown", track);
    };
  }, []);

  const flowDropPoint = useCallback(
    () => (lastPointerRef.current ? screenToFlowPosition(lastPointerRef.current) : undefined),
    [screenToFlowPosition],
  );

  const onConnect: OnConnect = useCallback(
    (connection) => connectNodes(connection, flowDropPoint()),
    [connectNodes, flowDropPoint],
  );

  // True between onReconnectStart and onReconnectEnd if the dragged endpoint
  // landed on a valid handle.
  const didReconnectRef = useRef(false);

  const onReconnectStart = useCallback(
    (_event: React.MouseEvent, edge: Edge) => {
      didReconnectRef.current = false;
      beginReconnect(edge.id);
    },
    [beginReconnect],
  );

  const onReconnect: OnReconnect = useCallback(
    (oldEdge, newConnection) => {
      didReconnectRef.current = true;
      applyReconnect(oldEdge, newConnection, flowDropPoint());
    },
    [applyReconnect, flowDropPoint],
  );

  const onReconnectEnd = useCallback(
    (
      event: MouseEvent | TouchEvent,
      edge: Edge,
      _handleType: HandleType,
      connectionState: FinalConnectionState,
    ) => {
      // Dropping the endpoint on empty canvas removes the connection; an
      // invalid drop on a node reverts silently (Excalidraw-style unbind).
      // `toNode` alone can't tell the two apart: it is also null over a node
      // whose handles are inactive for this drag (e.g. the edge's own node),
      // so check what is actually under the pointer.
      if (!didReconnectRef.current && connectionState.toNode == null) {
        const point = "changedTouches" in event ? event.changedTouches[0] : event;
        const under = point ? document.elementFromPoint(point.clientX, point.clientY) : null;
        if (!under?.closest(".react-flow__node")) deleteEdge(edge.id);
      }
      endReconnect();
    },
    [deleteEdge, endReconnect],
  );

  const onConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      // Reconnect drags also fire onConnectEnd; never spawn a child for them.
      if (useExplorationStore.getState().reconnectingEdgeId) return;

      if (connectionState.isValid || !connectionState.fromNode || !connectionState.fromHandle) {
        return;
      }

      // Dropped on a node but the connection was rejected (cycle, duplicate,
      // file as target): do nothing instead of spawning an overlapping child.
      if (connectionState.toNode) return;

      const point = "changedTouches" in event ? event.changedTouches[0] : event;
      if (!point) return;

      const flowPosition = screenToFlowPosition({ x: point.clientX, y: point.clientY });
      const side = (connectionState.fromHandle.id ?? "source-right").replace(
        "source-",
        "",
      ) as ExplorationSide;

      spawnChild(connectionState.fromNode.id, side, {
        x: flowPosition.x - NODE_WIDTH / 2,
        y: flowPosition.y - NODE_HEIGHT_ESTIMATE / 2,
      });
    },
    [screenToFlowPosition, spawnChild],
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      const files = Array.from(event.dataTransfer.files);
      if (files.length === 0) return;

      event.preventDefault();
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      addFileNodes(files, position);
    },
    [screenToFlowPosition, addFileNodes],
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const onFilesSelected = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      // Allow re-selecting the same file later.
      event.target.value = "";
      if (files.length === 0) return;

      const position = screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });
      addFileNodes(files, position);
    },
    [screenToFlowPosition, addFileNodes],
  );

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onConnectEnd={onConnectEnd}
      onReconnect={onReconnect}
      onReconnectStart={onReconnectStart}
      onReconnectEnd={onReconnectEnd}
      onEdgeMouseEnter={onEdgeMouseEnter}
      onEdgeMouseLeave={onEdgeMouseLeave}
      reconnectRadius={12}
      // Edge endpoints sit exactly on the node side handles; a selected edge
      // must be raised above the node layer or its reconnect anchors could
      // never be grabbed (Excalidraw likewise requires selecting the arrow).
      elevateEdgesOnSelect
      isValidConnection={isValidConnection}
      connectionRadius={48}
      connectionLineType={ConnectionLineType.SmoothStep}
      onDragOver={onDragOver}
      onDrop={onDrop}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.5, maxZoom: 1 }}
      minZoom={0.2}
      maxZoom={1.5}
      defaultEdgeOptions={{
        type: "exploration",
        style: { strokeWidth: 1.5, stroke: "#8b8b93" },
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: "#8b8b93" },
      }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} />
      <Panel position="top-left" style={{ margin: 0, padding: 20 }}>
        <div className={cn("flex items-center px-4 py-2", GLASS_PILL)}>
          <img src={logo} alt="Molizane" className="h-6 w-auto" />
        </div>
      </Panel>
      <Panel position="top-center" style={{ margin: 0, paddingTop: 20 }}>
        <div className={cn("px-4 py-1.5", GLASS_PILL)}>
          <span className="text-sm font-medium text-muted-foreground" suppressHydrationWarning>
            {dateLabel}
          </span>
        </div>
      </Panel>
      <Panel position="top-right" style={{ margin: 0, padding: 20 }}>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={UPLOAD_ACCEPT}
            className="hidden"
            onChange={onFilesSelected}
          />
          <button
            type="button"
            aria-label="Upload files"
            onClick={() => fileInputRef.current?.click()}
            className={cn("flex h-10 w-10 items-center justify-center", GLASS_PILL)}
          >
            <Upload className="h-4 w-4 text-foreground" />
          </button>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Go to a day"
                className={cn("flex h-10 w-10 items-center justify-center", GLASS_PILL)}
              >
                <CalendarDays className="h-4 w-4 text-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-auto rounded-2xl border border-gray-300/60 bg-white/70 p-0 shadow-none ring-0 backdrop-blur-md dark:border-gray-300/20 dark:bg-white/10"
            >
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
              />
            </PopoverContent>
          </Popover>
        </div>
      </Panel>
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

export function ExplorationCanvas() {
  return (
    <div className="h-dvh w-dvw">
      <ReactFlowProvider>
        <Canvas />
      </ReactFlowProvider>
    </div>
  );
}
