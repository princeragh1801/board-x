/** English strings — the source of truth for message keys. */
export const en = {
  'app.name': 'BoardX',
  'pages.previous': 'Previous page',
  'pages.next': 'Next page',
  'pages.add': 'Add page',
  'pages.counter': 'Page {current} of {total}',
  'pages.show': 'Show pages',
  'pages.hide': 'Hide pages',
  'pages.strip': 'Pages',
  'pages.thumbnail': 'Page {n}',
  'pages.actions': 'Page {n} actions',
  'pages.duplicate': 'Duplicate',
  'pages.delete': 'Delete',
  'pages.moveEarlier': 'Move earlier',
  'pages.moveLater': 'Move later',
  'common.close': 'Close',
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
