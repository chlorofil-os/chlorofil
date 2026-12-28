import type { ReactNode } from "react";
import type { ShellLayout } from "@/core";
import { usePanelView } from "@/bindings/react";
import { useShellModel } from "@/state/shellModel";
import { BarSeparator } from "./BarSeparator";
import { DockedCard } from "./DockedCard";
import { NavPanel, PanelToggle } from "./NavPanel";
import { PageHoldBanner } from "./PageHoldBanner";
import { SaveFailureBanner } from "./SaveFailureBanner";
import { Stage } from "./Stage";
import { TopBar } from "./TopBar";
import { WorkspaceBreadcrumb } from "./WorkspaceBreadcrumb";
import { WorkspaceMenu } from "./WorkspaceMenu";
import { InboxButton } from "./Inbox";
import { cn } from "@/lib/cn";

/**
 * Layout `cards` (spec 05-shell §1.2): the navigation panel, the stage card and the dock in a row,
 * the bottom dock under them; the shell controls sit in the stage card's title bar.
 */
function CardsLayout() {
  const { panel, dock, bottomDock, inbox } = useShellModel();
  const { wide } = usePanelView(panel.state);
  const row = (
    <div className="flex min-h-0 flex-1 gap-2">
      <NavPanel />
      <Stage
        titleLeading={
          <>
            <PanelToggle />
            <BarSeparator />
            <WorkspaceBreadcrumb />
            <BarSeparator />
          </>
        }
        titleTrailing={
          <>
            <BarSeparator />
            {inbox ? <InboxButton inbox={inbox} /> : null}
            <WorkspaceMenu />
          </>
        }
        banner={
          <>
            <SaveFailureBanner />
            <PageHoldBanner />
          </>
        }
        overlay={wide ? null : <DockedCard controller={dock} overlay />}
      />
      {wide ? <DockedCard controller={dock} /> : null}
    </div>
  );
  if (!bottomDock) return row;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {row}
      <DockedCard controller={bottomDock} />
    </div>
  );
}

/**
 * Layout `classic` (spec 05-shell §1.2): the top bar, then the navigation panel beside the stage
 * card and the dock, the bottom dock under those two.
 */
function ClassicLayout() {
  const { panel, dock, bottomDock } = useShellModel();
  const { wide } = usePanelView(panel.state);
  const stage = (
    <>
      <Stage overlay={wide ? null : <DockedCard controller={dock} overlay />} />
      {wide ? <DockedCard controller={dock} /> : null}
    </>
  );
  return (
    <>
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <NavPanel belowTopBar />
        <div
          className={cn(
            "flex min-w-0 flex-1 gap-2 bg-chlorofil-desktop p-2",
            bottomDock && "min-h-0 flex-col",
          )}
        >
          {bottomDock ? <div className="flex min-h-0 flex-1 gap-2">{stage}</div> : stage}
          {bottomDock ? <DockedCard controller={bottomDock} /> : null}
        </div>
      </div>
    </>
  );
}

const BODIES: Record<ShellLayout, () => ReactNode> = {
  cards: CardsLayout,
  classic: ClassicLayout,
};

/**
 * The body of the effective layout (spec 05-shell §1.2): both compose the same parts and only
 * decide where they sit. A `Record` over `ShellLayout`, so a new layout fails to compile until it
 * has a body.
 */
export function LayoutBody({ shellLayout }: { shellLayout: ShellLayout }) {
  const Body = BODIES[shellLayout];
  return <Body />;
}
