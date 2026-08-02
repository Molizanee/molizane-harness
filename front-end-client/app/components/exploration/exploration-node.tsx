import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Handle, Position, useConnection, type NodeProps } from "@xyflow/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Link2,
  Loader2,
  Paperclip,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Separator } from "~/components/ui/separator";
import { Textarea } from "~/components/ui/textarea";
import { MODEL_OPTIONS, SKILL_OPTIONS, TOOL_OPTIONS } from "~/lib/exploration/agent-config";
import { FILE_CATEGORY_ICON, formatFileSize } from "~/lib/exploration/file-type";
import { GLASS_POPOVER } from "~/lib/exploration/glass";
import { ROOT_ID, useExplorationStore } from "~/lib/exploration/store";
import type { ExplorationNodeType, ExplorationSide, FileNodeType } from "~/lib/exploration/types";
import { cn } from "~/lib/utils";

const SIDE_HANDLES: Array<{
  side: ExplorationSide;
  position: Position;
  Icon: typeof ArrowUp;
  className: string;
}> = [
  {
    side: "top",
    position: Position.Top,
    Icon: ArrowUp,
    className: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2",
  },
  {
    side: "right",
    position: Position.Right,
    Icon: ArrowRight,
    className: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2",
  },
  {
    side: "bottom",
    position: Position.Bottom,
    Icon: ArrowDown,
    className: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
  },
  {
    side: "left",
    position: Position.Left,
    Icon: ArrowLeft,
    className: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2",
  },
];

// When the mouse hovers a connection bound to a side, that side's "new
// connection" button slides out of the way (perpendicular to the arrow) so
// the existing edge can be grabbed without starting a new one.
const DODGE_OFFSET: Record<ExplorationSide, string> = {
  left: "-translate-y-[50px]",
  right: "-translate-y-[50px]",
  top: "-translate-x-[50px]",
  bottom: "-translate-x-[50px]",
};

const TARGET_HANDLES: Array<{ side: ExplorationSide; position: Position; className: string }> = [
  { side: "top", position: Position.Top, className: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2" },
  { side: "right", position: Position.Right, className: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2" },
  { side: "bottom", position: Position.Bottom, className: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2" },
  { side: "left", position: Position.Left, className: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2" },
];

function ExplorationNodeComponent({ id, data }: NodeProps<ExplorationNodeType>) {
  const currentVersion = data.versions[data.currentIndex] ?? null;
  const [draft, setDraft] = useState(currentVersion?.prompt ?? "");
  const [isDragOver, setIsDragOver] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const submit = useExplorationStore((s) => s.submit);
  const setCurrentIndex = useExplorationStore((s) => s.setCurrentIndex);
  const deleteNode = useExplorationStore((s) => s.deleteNode);
  const hasParent = useExplorationStore((s) => s.hasParent(id));
  const attachFiles = useExplorationStore((s) => s.attachFiles);
  const removeFile = useExplorationStore((s) => s.removeFile);
  const processFile = useExplorationStore((s) => s.processFile);
  const setModel = useExplorationStore((s) => s.setModel);
  const toggleTool = useExplorationStore((s) => s.toggleTool);
  const toggleSkill = useExplorationStore((s) => s.toggleSkill);
  const nodes = useExplorationStore((s) => s.nodes);
  const edges = useExplorationStore((s) => s.edges);
  const dragCounter = useRef(0);

  // While a connection is dragged from another node, the whole box becomes a
  // drop zone (Excalidraw-style binding). Which overlay activates depends on
  // the loose end: dragging from a source handle means the target end is
  // loose; dragging an edge's source end starts from its target handle.
  const isTargetCandidate = useConnection(
    (c) => c.inProgress && c.fromNode?.id !== id && c.fromHandle?.type === "source",
  );
  const isSourceCandidate = useConnection(
    (c) => c.inProgress && c.fromNode?.id !== id && c.fromHandle?.type === "target",
  );

  // Sides of this node occupied by the hovered edge, as "a,b" so the selector
  // returns a stable primitive (no re-render for unaffected nodes).
  const dodgedSidesKey = useExplorationStore((s) => {
    if (!s.hoveredEdgeId) return "";
    const edge = s.edges.find((e) => e.id === s.hoveredEdgeId);
    if (!edge) return "";
    const sides: string[] = [];
    if (edge.source === id && edge.sourceHandle?.startsWith("source-")) {
      sides.push(edge.sourceHandle.replace("source-", ""));
    }
    if (edge.target === id && edge.targetHandle?.startsWith("target-")) {
      sides.push(edge.targetHandle.replace("target-", ""));
    }
    return sides.join(",");
  });
  const dodgedSides = useMemo(
    () => new Set(dodgedSidesKey.split(",").filter(Boolean)),
    [dodgedSidesKey],
  );

  const contextChips = useMemo(
    () =>
      data.contextIds
        .map((cid) => nodes.find((n) => n.id === cid))
        .filter((n): n is ExplorationNodeType => n?.type === "exploration")
        .map((n) => n.data.versions[n.data.currentIndex]?.prompt || "(empty)"),
    [data.contextIds, nodes],
  );

  const contextFiles = useMemo(
    () =>
      data.contextIds
        .flatMap((cid) => {
          const node = nodes.find((n) => n.id === cid);
          return node?.type === "exploration" ? node.data.files : [];
        })
        .filter((f) => f.status === "done"),
    [data.contextIds, nodes],
  );

  const linkedFiles = useMemo(() => {
    const scopeIds = [id, ...data.contextIds];
    const seen = new Set<string>();
    return edges
      .filter((e) => scopeIds.includes(e.target))
      .map((e) => nodes.find((n) => n.id === e.source))
      .filter((n): n is FileNodeType => n?.type === "file")
      .filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)));
  }, [id, data.contextIds, edges, nodes]);

  useEffect(() => {
    setDraft(currentVersion?.prompt ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.currentIndex, data.versions]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const isStreaming = data.status === "streaming";
  const versionCount = data.versions.length;
  const canGoPrev = data.currentIndex > 0;
  const canGoNext = data.currentIndex < versionCount - 1;

  const handleSubmit = useCallback(() => {
    if (!draft.trim() || isStreaming) return;
    void submit(id, draft);
  }, [draft, isStreaming, id, submit]);

  const handleDragEnter = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounter.current += 1;
    setIsDragOver(true);
  }, []);

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounter.current = Math.max(0, dragCounter.current - 1);
    if (dragCounter.current === 0) setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      // Keep the drop from also reaching the canvas, which would create a
      // detached file node on top of attaching here.
      event.stopPropagation();
      dragCounter.current = 0;
      setIsDragOver(false);
      const files = Array.from(event.dataTransfer.files);
      if (files.length > 0) attachFiles(id, files);
    },
    [id, attachFiles],
  );

  return (
    <div
      className="group relative w-[400px]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {SIDE_HANDLES.map(({ side, position, Icon, className }) => {
        const dodging = dodgedSides.has(side);
        return (
          <Handle
            key={side}
            id={`source-${side}`}
            type="source"
            position={position}
            className={cn(
              // The Handle itself stays put (it anchors edges); the visible
              // button is the child span, which can dodge without moving
              // edge endpoints.
              "!h-7 !w-7 !rounded-full !border-none !bg-transparent !opacity-0 !shadow-none",
              "transition-opacity duration-150 group-hover:!opacity-100",
              // Surface the precise anchors while an edge's source end is
              // being re-linked toward this node.
              isSourceCandidate && "!opacity-100",
              dodging && "!pointer-events-none !opacity-100",
              className,
            )}
          >
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border border-border",
                "bg-background shadow-sm transition-transform duration-150 hover:bg-accent",
                dodging && ["pointer-events-auto", DODGE_OFFSET[side]],
              )}
            >
              <Icon className="pointer-events-none h-3.5 w-3.5 text-muted-foreground" />
            </span>
          </Handle>
        );
      })}

      {TARGET_HANDLES.map(({ side, position, className }) => (
        <Handle
          key={side}
          id={`target-${side}`}
          type="target"
          position={position}
          className={cn(
            // Snap dots on the four sides while this node can receive the
            // loose target end (Excalidraw's midpoint indicators).
            isTargetCandidate
              ? "!h-2.5 !w-2.5 !rounded-full !border-2 !border-background !bg-primary/70 !opacity-100"
              : "!h-2 !w-2 !border-none !bg-transparent !opacity-0",
            "transition-opacity duration-150",
            className,
          )}
        />
      ))}

      <div
        className={cn(
          "overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-none transition-all duration-300 ease-out hover:shadow-lg",
          isDragOver
            ? "border-primary bg-accent/40"
            : data.stale
              ? "border-amber-500/60"
              : "border-border",
          isStreaming && "exploration-processing",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2">
          <Select value={data.model} onValueChange={(value) => setModel(id, value)}>
            <SelectTrigger
              size="sm"
              className="h-6 gap-1 border-none bg-transparent px-0 text-[11px] font-medium text-muted-foreground shadow-none hover:text-foreground focus:ring-0 focus-visible:ring-0"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" className={cn("ring-0", GLASS_POPOVER)}>
              {MODEL_OPTIONS.map((model) => (
                <SelectItem key={model.id} value={model.id} className="text-xs">
                  {model.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-0.5">
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <SlidersHorizontal className="h-3 w-3" />
                {data.enabledTools.length + data.enabledSkills.length}/
                {TOOL_OPTIONS.length + SKILL_OPTIONS.length}
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className={cn("w-56 ring-0", GLASS_POPOVER)}>
              <div className="flex flex-col gap-2.5">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">Tools</p>
                  <div className="flex flex-col gap-1.5">
                    {TOOL_OPTIONS.map((tool) => (
                      <label key={tool.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={data.enabledTools.includes(tool.id)}
                          onCheckedChange={() => toggleTool(id, tool.id)}
                        />
                        {tool.label}
                      </label>
                    ))}
                  </div>
                </div>
                <Separator />
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">Skills</p>
                  <div className="flex flex-col gap-1.5">
                    {SKILL_OPTIONS.map((skill) => (
                      <label key={skill.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={data.enabledSkills.includes(skill.id)}
                          onCheckedChange={() => toggleSkill(id, skill.id)}
                        />
                        {skill.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* The start of the graph can't be deleted. */}
          {id !== ROOT_ID && (
            <button
              type="button"
              aria-label="Delete chat box"
              onClick={() => deleteNode(id)}
              className="rounded-full p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          </div>
        </div>

        {contextChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-4 py-2.5">
            <Link2 className="h-3 w-3 shrink-0 text-muted-foreground" />
            {contextChips.map((text, i) => (
              <Badge
                key={i}
                variant="secondary"
                className="max-w-[150px] truncate text-[11px] font-normal"
                title={text}
              >
                {text}
              </Badge>
            ))}
          </div>
        )}

        {(contextFiles.length > 0 || linkedFiles.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-4 py-2.5">
            <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />
            {contextFiles.map((file) => (
              <Badge
                key={file.id}
                variant="outline"
                className="max-w-[150px] truncate text-[11px] font-normal"
                title={file.summary ?? file.name}
              >
                {file.name}
              </Badge>
            ))}
            {linkedFiles.map((fileNode) => (
              <Badge
                key={fileNode.id}
                variant="outline"
                className="max-w-[150px] truncate text-[11px] font-normal"
                title={fileNode.data.name}
              >
                {fileNode.data.name}
              </Badge>
            ))}
          </div>
        )}

        {data.files.length > 0 && (
          <div className="flex flex-col gap-1.5 border-b border-border/60 px-4 py-2.5">
            {data.files.map((file) => {
              const Icon = FILE_CATEGORY_ICON[file.category];
              const isIdle = file.status === "idle";
              const isProcessing = file.status === "processing";
              return (
                <div key={file.id} className="flex flex-col gap-1">
                  <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[11px] text-secondary-foreground">
                    <button
                      type="button"
                      onClick={() => isIdle && processFile(id, file.id)}
                      disabled={!isIdle}
                      className="flex min-w-0 items-center gap-1 disabled:cursor-default"
                      title={isIdle ? "Click to analyze" : undefined}
                    >
                      {isProcessing ? (
                        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                      ) : (
                        <Icon className="h-3 w-3 shrink-0" />
                      )}
                      <span className="max-w-[110px] truncate" title={file.name}>
                        {file.name}
                      </span>
                    </button>
                    <span className="text-muted-foreground">{formatFileSize(file.size)}</span>
                    {isIdle && (
                      <span className="text-muted-foreground">click to analyze</span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFile(id, file.id)}
                      className="ml-auto text-muted-foreground hover:text-foreground"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                  {file.summary && (
                    <p className="rounded-md bg-muted/60 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
                      {file.summary}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="px-4 py-3.5">
          <Textarea
            ref={textareaRef}
            value={draft}
            placeholder={
              hasParent ? "Continue from this context..." : "Start a new exploratory..."
            }
            className="min-h-[44px] resize-none border-none bg-transparent p-0 shadow-none focus-visible:ring-0"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {isStreaming ? "Thinking..." : "Ctrl/Cmd + Enter to send"}
            </span>
            <Button
              size="sm"
              className="rounded-full bg-white text-black hover:bg-white/90"
              onClick={handleSubmit}
              disabled={isStreaming || !draft.trim()}
            >
              {isStreaming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : versionCount > 0 ? (
                "Regenerate"
              ) : (
                "Send"
              )}
            </Button>
          </div>
        </div>

        {currentVersion && (
          <>
            <Separator />
            <div className="px-4 py-3.5 text-sm leading-relaxed text-foreground/90">
              {currentVersion.response}
            </div>
            {versionCount > 1 && (
              <div className="flex items-center justify-center gap-2 border-t border-border/60 py-1.5">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6"
                  disabled={!canGoPrev}
                  onClick={() => setCurrentIndex(id, data.currentIndex - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="text-[11px] text-muted-foreground">
                  {data.currentIndex + 1} / {versionCount}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6"
                  disabled={!canGoNext}
                  onClick={() => setCurrentIndex(id, data.currentIndex + 1)}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </>
        )}

        {data.stale && (
          <>
            <Separator />
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs text-amber-600 dark:text-amber-400">
              <span>Upstream context changed</span>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-xs"
                onClick={handleSubmit}
              >
                <RefreshCw className="mr-1 h-3 w-3" />
                Regenerate
              </Button>
            </div>
          </>
        )}
      </div>

      {/* The first chatbox is the start of the graph. */}
      {id === ROOT_ID && (
        <span
          className={cn(
            "pointer-events-none absolute -top-2.5 left-4 z-10 rounded-full",
            "border border-emerald-300/70 bg-emerald-100 px-2.5 py-0.5",
            "text-[10px] font-semibold text-emerald-700",
            "dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400",
          )}
        >
          start
        </span>
      )}

      {/* Whole-box drop targets for connections, active only while dragging
          one, so they never block typing, clicks, or node dragging. Strict
          connection mode requires matching handle types, so there is one
          overlay per type; at most one is pointer-active per drag. */}
      <Handle
        id="target-overlay"
        type="target"
        position={Position.Left}
        isConnectableStart={false}
        className={cn(
          "!absolute !inset-0 !h-full !w-full !transform-none !rounded-3xl",
          "!border-2 !border-transparent !bg-transparent !opacity-100",
          isTargetCandidate ? "!pointer-events-auto" : "!pointer-events-none",
          "[&.connectingto]:!border-primary [&.connectingto]:!bg-primary/5",
          "[&.connectingto:not(.valid)]:!border-destructive [&.connectingto:not(.valid)]:!bg-destructive/5",
        )}
      />
      <Handle
        id="source-overlay"
        type="source"
        position={Position.Left}
        isConnectableStart={false}
        className={cn(
          "!absolute !inset-0 !h-full !w-full !transform-none !rounded-3xl",
          "!border-2 !border-transparent !bg-transparent !opacity-100",
          isSourceCandidate ? "!pointer-events-auto" : "!pointer-events-none",
          "[&.connectingto]:!border-primary [&.connectingto]:!bg-primary/5",
          "[&.connectingto:not(.valid)]:!border-destructive [&.connectingto:not(.valid)]:!bg-destructive/5",
        )}
      />
    </div>
  );
}

export const ExplorationNode = memo(ExplorationNodeComponent);
