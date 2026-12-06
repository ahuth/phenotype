/**
 * What library specimens show: whole pages of many kinds of product, and single UI elements. The
 * library is about taste in general, not the person's product (that's what product rounds are for),
 * on the bet that taste carries across products. Subjects keep the library varied, and a comparison
 * is always of two specimens of the same subject: the same thing in two styles.
 */

export type Scope = 'page' | 'element'

export type Subject = {
  /** What to show. The model invents the content: a believable product nobody is designing. */
  brief: string
  label: string
  /** A constraint of the medium that every design of this subject must respect, if any. */
  medium?: string
  scope: Scope
}

const subjects = {
  'agent-ide': {
    brief:
      'The main screen of a workspace for directing several AI coding agents at once: threads of agent work, the change an agent proposed with its diff, task status, approvals waiting, and spend.',
    label: 'Agent IDE',
    scope: 'page',
  },
  'chat-thread': {
    brief:
      'A conversation thread in a team chat: about 8 messages from 3-4 people, with a reply thread indicator, reactions, a shared file, and the message composer.',
    label: 'Chat thread',
    scope: 'element',
  },
  'command-palette': {
    brief:
      'An open command palette over a dimmed app: a search field with a query typed, grouped results (actions, files, people) with icons and keyboard shortcuts, one result highlighted.',
    label: 'Command palette',
    scope: 'element',
  },
  dashboard: {
    brief:
      'The home overview of a project management tool for a small studio: active projects, hours logged, outstanding invoices and recent activity.',
    label: 'Dashboard',
    scope: 'page',
  },
  'data-table': {
    brief:
      'A data table of about 8 rows (orders, invoices or tickets) with a toolbar of filters and search, sortable columns, status badges, a selected row, and pagination.',
    label: 'Data table',
    scope: 'element',
  },
  'landing-page': {
    brief:
      'The landing page of a new product for small teams: a hero with the value proposition and a call to action, product features, social proof, and pricing.',
    label: 'Landing page',
    scope: 'page',
  },
  messaging: {
    brief:
      'The main screen of a team messaging app: channels and direct messages, an active conversation with replies and reactions, and mentions to catch up on.',
    label: 'Messaging app',
    scope: 'page',
  },
  'metric-cards': {
    brief:
      'A row of 4 metric cards (revenue, active users, conversion, churn) with values, changes over the last period, and small charts, above a larger chart of one metric over 12 months.',
    label: 'Metrics and charts',
    scope: 'element',
  },
  'nav-sidebar': {
    brief:
      'An app sidebar: workspace switcher, primary navigation with icons and counts (one item current), a collapsible group of projects, and the signed-in user at the bottom.',
    label: 'Navigation sidebar',
    scope: 'element',
  },
  'pricing-cards': {
    brief:
      'A pricing section with 3 plans (one highlighted as recommended), prices with a monthly/yearly toggle, feature lists, and calls to action.',
    label: 'Pricing',
    scope: 'element',
  },
  'settings-form': {
    brief:
      'A settings form: section navigation, then a profile section with text fields, a select, toggles, a validation error on one field, and save/cancel buttons.',
    label: 'Settings form',
    scope: 'element',
  },
  storefront: {
    brief:
      'A product page of an online shop for an independent brand: the product gallery, options, price, add to cart, reviews and related products.',
    label: 'Storefront',
    scope: 'page',
  },
  terminal: {
    brief:
      'The main screen of a terminal app for managing deployments: services and their status, a live log stream, and recent deploys with who shipped them.',
    label: 'Terminal app',
    medium:
      'This product runs in a terminal. Render it as a terminal window: a monospace character grid, drawn with text, box-drawing characters and a terminal color palette. Make every design decision within those constraints.',
    scope: 'page',
  },
} satisfies Record<string, Subject>

export type SubjectId = keyof typeof subjects

export const SUBJECTS: Record<SubjectId, Subject> = subjects

export const SUBJECT_KEYS = Object.keys(SUBJECTS) as SubjectId[]
