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
  time, due dates, assignees, @mentions in content, reports, domain dashboards, accounts, teams
  and billing.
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

A missing provision is a framework feature request; the domain feature itself stays in the
application.
