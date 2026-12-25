# Application requirements

What belongs to an application built on ChloroFilOS, and what the framework provides for it
(plan decision 110).

- **Framework** ([spec/](spec/00-overview.md)): the card framework (model, registry, view
  contract, rules, command registry, shells, adapters, persistence, sync, share, assistant
  plumbing) and the contracts, provisions and APIs an application builds on. Built-in types stay
  domain-free: `container`, `note`, `link`, `trash`, `templates`, `assistant`, `app`, `query` and
  the leaf type `file`. Which framework decisions each domain relies on:
  [00-overview §6](spec/00-overview.md); what stays the developer's:
  [00-overview §4](spec/00-overview.md).
- **Application:** anything that needs knowledge of a domain: tasks, projects, clients, sprints,
  time, due dates, assignees, @mentions in content, reports, domain dashboards, teams, billing,
  plans, SSO and branding (tenants, users and members are the framework's, decision 248).
- **Test:** a framework item is generic over all card types and domains, or is a contract,
  provision or API. Everything else is the application's.

## Provisions applications build on

| Need | Provision | Spec |
| --- | --- | --- |
| Domain card types, their actions and rollups | `CardTypeDef`, `actions`, `summarize`, facts | [02-card-types](spec/02-card-types.md), [04-facts-query](spec/04-facts-query.md) |
| Boards, reports and "my items" views | `ctx.read` / `ctx.query` / `ctx.watch` in a read scope, `workspace.card.query`, the `query` type, shell layouts | [04-facts-query §3](spec/04-facts-query.md), [03-views §3](spec/03-views.md) |
| Values that depend on the date | `env.now`, `wakeAt`, `onWake` | [04-facts-query](spec/04-facts-query.md) |
| Reminders and other notifications | `ctx.call("workspace.notify")` with `deliverAt` and `key`, the inbox, channels, preferences, Web Push | [03-views §1.4](spec/03-views.md), [06-persistence-sync](spec/06-persistence-sync.md) |
| Assignees and mentions | the people directory (`workspace.people.list`), reference tokens in rich text | [03-views §1.6](spec/03-views.md) |
| Following a card | card watches (`workspace.watch`) | [05-shell §5.3](spec/05-shell.md) |
| Where a type may live | placement rules and card capabilities | [01-model §6](spec/01-model.md) |
| Templates | the `templates` card and `workspace.template.use` | [02-card-types §4](spec/02-card-types.md) |
| Files | the `file` type on contract level L5 | [06-persistence-sync §10](spec/06-persistence-sync.md) |
| Exports | `workspace.export`, Markdown export, `workspace.card.query { format }` | [06-persistence-sync §3](spec/06-persistence-sync.md) |
| Accounts, tenants and members | tenants above workspaces, `/me`, root grants as workspace membership, `workspace.tenant.*`, `workspace.members.*` (decisions 248–253) | [01-model §9](spec/01-model.md), [06-persistence-sync §5.5](spec/06-persistence-sync.md) |
| Workspaces with different roots (A-1) | `WorkspaceEntry.rootType`, the mount's `rootTypes`, `workspace.directory.create { rootType }` (decision 298) | [01-model §9](spec/01-model.md), [09-architecture §5.1](spec/09-architecture.md) |
| The card's workspace in a view (A-2) | `ctx.workspaceId` (decision 299) | [03-views §1.1](spec/03-views.md) |
| A deleted workspace (A-7) | 410 `workspace-gone`: the client drops the workspace and its local copy, never re-seeds it (decision 300) | [06-persistence-sync §9.6](spec/06-persistence-sync.md) |
| Server-backed or async assistant tools (A-3) | async card actions (`load` then a pure `run`), host `app.*` tools with async handlers, `ToolEnv.signal` / `current()`, Stop aborting a pending call (decision 304) | [07-commands §3, §6.1](spec/07-commands.md), [08-assistant §2](spec/08-assistant.md) |
| Non-sum rollups through nested containers (A-4) | `rollupFacts` entries `{ fact, op: "min" \| "max" }`, one op per fact across the registry, core `rollUpFacts` (decision 302) | [04-facts-query §1.2](spec/04-facts-query.md) |
| Templates scoped to a subtree or a card type (A-5) | `TemplateScope { under?, parentTypes? }` in the templates card, `workspace.template.setScope`, `templateOutOfScope`, `workspace.template.list { parentId }` (decision 303) | [02-card-types §4](spec/02-card-types.md), [07-commands §5.1](spec/07-commands.md) |
| Field-level read restriction inside a card (A-6) | `privatePaths` (decision 165), already in force: a type marks JSON Pointers into `data` visible only from an `editor` or `owner` grant; the backend strips them for lower grants and keeps them on their writes, summaries, facts and the assistant never see them. That is the requested restriction, so A-6 closed with no new provision; a mount without a backend has one user with every grant | [01-model §8](spec/01-model.md), [06-persistence-sync §9.4](spec/06-persistence-sync.md) |

A missing provision is a framework feature request; the domain feature itself stays in the
application.

## Requested by applications

Provisions an application needs and the framework does not have yet. Each row names the
application, the need, the current workaround and what breaks without it. The owner decides
whether and when a row becomes a framework decision; until then the application keeps its
workaround and never patches the framework.

| # | Application | Need | Workaround in the application | Impact without it |
| --- | --- | --- | --- | --- |
