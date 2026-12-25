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

A missing provision is a framework feature request; the domain feature itself stays in the
application.

## Requested by applications

Provisions an application needs and the framework does not have yet. Each row names the
application, the need, the current workaround and what breaks without it. The owner decides
whether and when a row becomes a framework decision; until then the application keeps its
workaround and never patches the framework.

| # | Application | Need | Workaround in the application | Impact without it |
| --- | --- | --- | --- | --- |
| A-3 | calc-v2 (N2) | Server-backed or async tools the assistant can call (for example "save this quote", "list my commissions") | view-level fetch plus pure `adopt` / `refresh` actions; an optional separate domain MCP edge | the assistant cannot act on domain data that lives behind the application's API |
| A-4 | calc-v2 (N4) | Non-sum fact aggregation in rollups: `min`, `max`, earliest date | the parent computes it in its own `summarize` over direct children only | "cheapest premium", "next renewal" and "earliest expiry" cannot roll up through nested cards |
| A-5 | calc-v2 (N6) | Templates scoped to a subtree or a card type | one template set per workspace; presets as `defaultData` | per-class presets cannot be offered as templates |
| A-6 | calc-v2 (N7) | Field-level read restriction inside a card | keep PII and KYC out of cards; store ids and cached summaries only | any reader of a card sees all its data |
