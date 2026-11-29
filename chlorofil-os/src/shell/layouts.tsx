import type { ReactNode } from "react";
import type { LayoutOptions, PanelState, ShellLayout } from "@/core";
import type { CardActions } from "@/components/cardActions";
import type { PanelController } from "@/shell-common/panelController";
import type { StageController } from "@/shell-common/stageController";
import { usePanelView } from "@/bindings/react";
import { BarSeparator } from "./BarSeparator";
import { NavPanel, PanelToggle } from "./NavPanel";
import { PageHoldBanner } from "./PageHoldBanner";
import { SaveFailureBanner } from "./SaveFailureBanner";
import { Stage } from "./Stage";
import { TopBar } from "./TopBar";
import { WorkspaceBreadcrumb } from "./WorkspaceBreadcrumb";
import { WorkspaceMenu } from "./WorkspaceMenu";
import { InboxButton } from "./Inbox";
import type { InboxModel } from "@/shell-common/notifications";
import { cn } from "@/lib/cn";

/** What a layout's body receives from the shell. */
interface LayoutBodyProps {
  layout: LayoutOptions;
  actions: CardActions;
  panel: PanelState;
  /** The navigation panel's controller (shell-common/panelController.ts). */
  panelController: PanelController;
  /** The stage's controller (shell-common/stageController.ts). */
  stageController: StageController;
  /** Opens the conflict dialog (spec 06-persistence-sync §7). */
  onConflicts: () => void;
  /** The notification inbox: the bell beside the workspace menu; null without. */
  inbox: InboxModel | null;
  /**
   * The dock (spec 05-shell §1.4), empty while nothing is docked: beside the stage at ≥ 1024px,
   * else rendered with `overlay` inside the stage card, over its body and below its title bar.
   */
  dock: (overlay: boolean) => ReactNode;
  /**
   * The bottom dock (decision 239) in a shell with that slot, else null: a row under the stage (in
   * `cards` under the navigation panel too) at every width, never an overlay; empty while nothing
   * is docked there.
   */
  bottomDock: ReactNode;
}

/**
 * Layout `cards` (spec 05-shell §1.2): nothing outside the stage card but the navigation panel (a
 * card left of it at ≥ 1024px, else an overlay), the dock beside the stage, the bottom dock (a row
 * under both, in a shell with that slot), menus and dialogs. `[≡]`, breadcrumb, the inbox bell
 * (with notifications) and `[⋯]` sit in the stage card's title bar; the save-failure banner and the
 * page-hold indicator directly under it.
 */
function CardsLayout({
  layout,
  actions,
  panel,
  panelController,
  stageController,
  onConflicts,
  inbox,
  dock,
  bottomDock,
}: LayoutBodyProps) {
  const { wide } = usePanelView(panel);
  const row = (
    <div className="flex min-h-0 flex-1 gap-2">
      <NavPanel
        controller={panelController}
        layout={layout}
        actions={actions}
        onConflicts={onConflicts}
      />
      <Stage
        controller={stageController}
        actions={actions}
        titleLeading={
          <>
            <PanelToggle panel={panel} strings={actions.config.strings} />
            <BarSeparator />
            <WorkspaceBreadcrumb
              strings={actions.config.strings}
              trail={actions.config.chrome.crumbTrail}
              drag={actions.drag}
              navigate={actions.navigate}
            />
            <BarSeparator />
          </>
        }
        titleTrailing={
          <>
            <BarSeparator />
            {inbox ? <InboxButton inbox={inbox} strings={actions.config.strings} /> : null}
            <WorkspaceMenu
              layout={layout}
              panel={panel}
              strings={actions.config.strings}
              onConflicts={onConflicts}
            />
          </>
        }
        banner={
          <>
            <SaveFailureBanner strings={actions.config.strings} />
            <PageHoldBanner strings={actions.config.strings} />
          </>
        }
        overlay={wide ? null : dock(true)}
      />
      {wide ? dock(false) : null}
    </div>
  );
  if (bottomDock === null) return row;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {row}
      {bottomDock}
    </div>
  );
}

/**
 * Layout `classic` (spec 05-shell §1.2): top bar, then the navigation panel (docked at ≥ 1024px,
 * else an overlay below the top bar) beside the stage card, the dock right of it, and the bottom
 * dock under those two.
 */
function ClassicLayout({
  layout,
  actions,
  panel,
  panelController,
  stageController,
  onConflicts,
  inbox,
  dock,
  bottomDock,
}: LayoutBodyProps) {
  const { wide } = usePanelView(panel);
  const stage = (
    <>
      <Stage controller={stageController} actions={actions} overlay={wide ? null : dock(true)} />
      {wide ? dock(false) : null}
    </>
  );
  return (
    <>
      <TopBar
        layout={layout}
        panel={panel}
        strings={actions.config.strings}
        crumbTrail={actions.config.chrome.crumbTrail}
        drag={actions.drag}
        navigate={actions.navigate}
        onConflicts={onConflicts}
        inbox={inbox}
      />
      <div className="flex min-h-0 flex-1">
        <NavPanel
          controller={panelController}
          layout={layout}
          actions={actions}
          onConflicts={onConflicts}
          belowTopBar
        />
        <div
          className={cn(
            "flex min-w-0 flex-1 gap-2 bg-chlorofil-desktop p-2",
            bottomDock !== null && "min-h-0 flex-col",
          )}
        >
          {bottomDock === null ? stage : <div className="flex min-h-0 flex-1 gap-2">{stage}</div>}
          {bottomDock}
        </div>
      </div>
    </>
  );
}

const BODIES: Record<ShellLayout, (props: LayoutBodyProps) => ReactNode> = {
  cards: CardsLayout,
  classic: ClassicLayout,
};

/**
 * The body of the effective layout (spec 05-shell §1.2): both compose the same parts and only
 * decide where they sit. A `Record` over `ShellLayout`, so a new layout fails to compile until it
 * has a body.
 */
export function LayoutBody({
  shellLayout,
  ...props
}: LayoutBodyProps & { shellLayout: ShellLayout }) {
  const Body = BODIES[shellLayout];
  return <Body {...props} />;
}
