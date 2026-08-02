import { memo } from "react";
import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import { useExplorationStore } from "~/lib/exploration/store";

// Smoothstep edge with endpoint dots that appear on hover/selection so the
// draggable ends are discoverable, plus a midpoint X to destroy the
// connection once it is selected. React Flow's invisible reconnect anchors
// (sized by `reconnectRadius`) remain the actual grab surface for the ends.
function ExplorationEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  pathOptions,
  interactionWidth,
  selected,
}: EdgeProps) {
  const deleteEdge = useExplorationStore((s) => s.deleteEdge);

  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: pathOptions?.borderRadius ?? 24,
  });

  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={style}
        interactionWidth={interactionWidth ?? 20}
      />
      <circle
        cx={sourceX}
        cy={sourceY}
        r={4}
        className="exploration-edge-endpoint"
        data-selected={selected || undefined}
      />
      <circle
        cx={targetX}
        cy={targetY}
        r={4}
        className="exploration-edge-endpoint"
        data-selected={selected || undefined}
      />
      {selected && (
        <g
          transform={`translate(${labelX}, ${labelY})`}
          className="exploration-edge-delete"
          role="button"
          aria-label="Remove connection"
          onClick={(event) => {
            event.stopPropagation();
            deleteEdge(id);
          }}
        >
          <circle r={10} className="exploration-edge-delete-bg" />
          <path
            d="M -3.5 -3.5 L 3.5 3.5 M -3.5 3.5 L 3.5 -3.5"
            className="exploration-edge-delete-x"
          />
        </g>
      )}
    </>
  );
}

export const ExplorationEdge = memo(ExplorationEdgeComponent);
