import { memo, useMemo } from "react";
import { Handle, Position, useConnection, type NodeProps } from "@xyflow/react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { FILE_CATEGORY_ICON, formatFileSize } from "~/lib/exploration/file-type";
import { useExplorationStore } from "~/lib/exploration/store";
import type { ExplorationSide, FileNodeType } from "~/lib/exploration/types";
import { cn } from "~/lib/utils";

// When the mouse hovers a connection bound to a side, that side's "new
// connection" button slides out of the way (perpendicular to the arrow).
const DODGE_OFFSET: Record<ExplorationSide, string> = {
  left: "-translate-y-[50px]",
  right: "-translate-y-[50px]",
  top: "-translate-x-[50px]",
  bottom: "-translate-x-[50px]",
};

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

function FileNodeComponent({ id, data }: NodeProps<FileNodeType>) {
  const Icon = FILE_CATEGORY_ICON[data.category];

  // Files are never targets, but they are valid sources: an edge's source
  // end (dragged from the edge's target handle) may be re-linked onto a file.
  const isTargetCandidate = useConnection(
    (c) => c.inProgress && c.fromNode?.id !== id && c.fromHandle?.type === "source",
  );
  const isSourceCandidate = useConnection(
    (c) => c.inProgress && c.fromNode?.id !== id && c.fromHandle?.type === "target",
  );

  // Sides of this node occupied by the hovered edge (files are only sources).
  const dodgedSidesKey = useExplorationStore((s) => {
    if (!s.hoveredEdgeId) return "";
    const edge = s.edges.find((e) => e.id === s.hoveredEdgeId);
    if (!edge || edge.source !== id || !edge.sourceHandle?.startsWith("source-")) return "";
    return edge.sourceHandle.replace("source-", "");
  });
  const dodgedSides = useMemo(
    () => new Set(dodgedSidesKey.split(",").filter(Boolean)),
    [dodgedSidesKey],
  );

  return (
    <div className="group relative w-[220px]">
      {SIDE_HANDLES.map(({ side, position, Icon: HandleIcon, className }) => {
        const dodging = dodgedSides.has(side);
        return (
          <Handle
            key={side}
            id={`source-${side}`}
            type="source"
            position={position}
            className={cn(
              // The Handle stays put (it anchors edges); the visible button
              // is the child span, which can dodge without moving endpoints.
              "!h-6 !w-6 !rounded-full !border-none !bg-transparent !opacity-0 !shadow-none",
              "transition-opacity duration-150 group-hover:!opacity-100",
              isSourceCandidate && "!opacity-100",
              dodging && "!pointer-events-none !opacity-100",
              className,
            )}
          >
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full border border-border",
                "bg-background shadow-sm transition-transform duration-150 hover:bg-accent",
                dodging && ["pointer-events-auto", DODGE_OFFSET[side]],
              )}
            >
              <HandleIcon className="pointer-events-none h-3 w-3 text-muted-foreground" />
            </span>
          </Handle>
        );
      })}

      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-none transition-all duration-300 ease-out hover:shadow-lg">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
          <Icon className="h-4 w-4 text-secondary-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={data.name}>
            {data.name}
          </p>
          <p
            className={cn(
              "line-clamp-2 text-[11px] text-muted-foreground",
              data.description === null && "animate-pulse italic",
            )}
          >
            {data.description ?? "Analyzing file…"}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground/70">
            {formatFileSize(data.size)}
          </p>
        </div>
      </div>

      {/* Files are never valid connection targets; this catches the drop and
          shows the rejection instead of spawning a child box underneath. */}
      <Handle
        id="target-overlay"
        type="target"
        position={Position.Left}
        isConnectableStart={false}
        className={cn(
          "!absolute !inset-0 !h-full !w-full !transform-none !rounded-xl",
          "!border-2 !border-transparent !bg-transparent !opacity-100",
          isTargetCandidate ? "!pointer-events-auto" : "!pointer-events-none",
          "[&.connectingto]:!border-destructive [&.connectingto]:!bg-destructive/5",
        )}
      />
      {/* Re-linking an edge's source end onto this file is a valid move. */}
      <Handle
        id="source-overlay"
        type="source"
        position={Position.Left}
        isConnectableStart={false}
        className={cn(
          "!absolute !inset-0 !h-full !w-full !transform-none !rounded-xl",
          "!border-2 !border-transparent !bg-transparent !opacity-100",
          isSourceCandidate ? "!pointer-events-auto" : "!pointer-events-none",
          "[&.connectingto]:!border-primary [&.connectingto]:!bg-primary/5",
          "[&.connectingto:not(.valid)]:!border-destructive [&.connectingto:not(.valid)]:!bg-destructive/5",
        )}
      />
    </div>
  );
}

export const FileNode = memo(FileNodeComponent);
