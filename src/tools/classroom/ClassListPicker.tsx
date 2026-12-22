import { useState, useSyncExternalStore } from 'react';
import { tp, useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import {
  parseNames,
  sharedClassLists,
  type ClassList,
  type ClassListStore,
} from './ClassListStore';

const LAST_KEY = 'boardx.classList.last';

/** The class list last chosen in any classroom tool (remembered on this device). */
export function lastClassListId(): string | null {
  return readLast();
}

function readLast(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

function writeLast(id: string) {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    // Private mode etc.: remembering the last class is optional.
  }
}

/** Class lists from the store, plus the chosen one (remembered between sessions). */
export function useClassLists(store: ClassListStore = sharedClassLists()) {
  const lists = useSyncExternalStore(store.subscribe, () => store.lists());
  const [chosenId, setChosenId] = useState<string | null>(readLast);
  const current = lists.find((l) => l.id === chosenId) ?? lists[0] ?? null;
  const choose = (id: string) => {
    setChosenId(id);
    writeLast(id);
  };
  return { store, lists, current, choose };
}

/**
 * Choose, add and edit class lists. Lists are stored on the device (IndexedDB) and shared by the
 * name picker, group maker and spinner.
 */
export function ClassListPicker({
  store,
  lists,
  current,
  choose,
}: ReturnType<typeof useClassLists>) {
  const t = useT();
  const [editing, setEditing] = useState<ClassList | 'new' | null>(null);
  const showEditor = editing !== null || lists.length === 0;

  if (showEditor) {
    const existing = editing && editing !== 'new' ? editing : null;
    return (
      <ClassListEditor
        key={existing?.id ?? 'new'}
        list={existing}
        canCancel={lists.length > 0}
        onCancel={() => setEditing(null)}
        onSave={(name, names) => {
          const saved = store.save({ id: existing?.id, name, names });
          choose(saved.id);
          setEditing(null);
        }}
        onDelete={
          existing
            ? () => {
                store.remove(existing.id);
                setEditing(null);
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="bx-classlist">
      <label className="bx-field">
        <span>{t('classroom.classList')}</span>
        <select
          value={current?.id ?? ''}
          onChange={(e) => choose(e.target.value)}
          data-testid="class-list-select"
        >
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({tp('classroom.namesCount', l.names.length)})
            </option>
          ))}
        </select>
      </label>
      <button
        className="bx-btn"
        onClick={() => current && setEditing(current)}
        aria-label={t('classroom.editList')}
        title={t('classroom.editList')}
      >
        <Icon name="edit" />
      </button>
      <button
        className="bx-btn"
        onClick={() => setEditing('new')}
        aria-label={t('classroom.newList')}
        title={t('classroom.newList')}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}

function ClassListEditor({
  list,
  canCancel,
  onSave,
  onCancel,
  onDelete,
}: {
  list: ClassList | null;
  canCancel: boolean;
  onSave: (name: string, names: string[]) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(list?.name ?? '');
  const [text, setText] = useState(list?.names.join('\n') ?? '');
  const names = parseNames(text);
  const valid = name.trim().length > 0 && names.length > 0;

  return (
    <form
      className="bx-classlist-editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave(name, names);
      }}
    >
      {!canCancel && <p className="bx-muted">{t('classroom.noLists')}</p>}
      <label className="bx-field">
        <span>{t('classroom.listName')}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('classroom.listNamePlaceholder')}
          data-testid="class-list-name"
        />
      </label>
      <label className="bx-field">
        <span>
          {t('classroom.listNames')} · {tp('classroom.namesCount', names.length)}
        </span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('classroom.listNamesPlaceholder')}
          rows={6}
          data-testid="class-list-names"
        />
      </label>
      <div className="bx-row">
        <button type="submit" className="bx-btn bx-btn--primary" disabled={!valid}>
          {t('classroom.save')}
        </button>
        {canCancel && (
          <button type="button" className="bx-btn bx-btn--text" onClick={onCancel}>
            {t('classroom.cancel')}
          </button>
        )}
        {onDelete && (
          <button type="button" className="bx-btn bx-btn--text bx-danger" onClick={onDelete}>
            <Icon name="trash" />
            {t('classroom.deleteList')}
          </button>
        )}
      </div>
    </form>
  );
}
