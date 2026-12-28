import { type CardNode, childNumber, type LayoutSpec, liveIndexOf } from "@/core";
import type { CardActions } from "@/components/cardActions";
import { ChildTile } from "@/components/card/CardThumbnail";
import { dockGrid, tileGrid } from "@/shell-common/classes";
import { tileGridFor } from "@/shell-common/tiles";
import { CardLayout } from "./CardLayout";
import { TileGrid } from "./TileGrid";

/**
 * The layout a full view mounts in the stage or the dock (`docked`): `CardLayout`, with the tiles
 * of the card's own children numbered under it, the docked ones as placeholders. `limit`: only the
 * first tiles (the stage's first render after a zoom).
 */
export function ChildLayout({
  node,
  number,
  spec,
  actions,
  docked = false,
  limit,
}: {
  node: CardNode;
  number: string;
  spec: LayoutSpec;
  actions: CardActions;
  docked?: boolean;
  limit?: number;
}) {
  const renderTiles = (tiles: readonly CardNode[]) => (
    <TileGrid
      grid={tileGridFor(spec.layout, spec.options, docked)}
      nodes={tiles.slice(0, limit)}
      actions={actions}
      className={docked ? dockGrid : tileGrid}
      render={(child, span, grid) => (
        <ChildTile
          key={child.id}
          node={child}
          number={childNumber(number, liveIndexOf(node, child))}
          actions={actions}
          cols={span.cols}
          rows={span.rows}
          shape={span.shape}
          breakpoint={span.breakpoint}
          grid={grid}
        />
      )}
    />
  );
  return (
    <CardLayout
      ownerId={node.id}
      spec={spec}
      actions={actions}
      {...(spec.source === "children" ? { renderTiles } : {})}
    />
  );
}
