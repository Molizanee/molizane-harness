import { memo } from "react";
import { Handle, Position, useConnection, type NodeProps } from "@xyflow/react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { FILE_CATEGORY_ICON, formatFileSize } from "~/lib/exploration/file-type";
import type { ExplorationSide, FileNodeType } from "~/lib/exploration/types";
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

function FileNodeComponent({ id, data }: NodeProps<FileNodeType>) {
  const Icon = FILE_CATEGORY_ICON[data.category];

  const isConnectionTarget = useConnection(
    (c) => c.inProgress && c.fromNode?.id !== id,
  );

  return (
    <div className="group relative w-[220px]">
      {SIDE_HANDLES.map(({ side, position, Icon: HandleIcon, className }) => (
        <Handle
          key={side}
          id={`source-${side}`}
          type="source"
          position={position}
          className={cn(
            "!flex !h-6 !w-6 !items-center !justify-center !rounded-full !border !border-border",
            "!bg-background !opacity-0 !shadow-sm transition-opacity duration-150",
            "group-hover:!opacity-100 hover:!bg-accent",
            className,
          )}
        >
          <HandleIcon className="pointer-events-none h-3 w-3 text-muted-foreground" />
        </Handle>
      ))}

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
          isConnectionTarget ? "!pointer-events-auto" : "!pointer-events-none",
          "[&.connectingto]:!border-destructive [&.connectingto]:!bg-destructive/5",
        )}
      />
    </div>
  );
}

export const FileNode = memo(FileNodeComponent);
