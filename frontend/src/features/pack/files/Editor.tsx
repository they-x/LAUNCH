import { useEffect, useRef, useState } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { bracketMatching, HighlightStyle, indentOnInput, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { Download, Search } from 'lucide-react';
import { IconButton, keys } from '@/socle';
import { ApiError } from '@/lib/api';
import { refreshPack } from '@/lib/data';
import { baseName } from '@/lib/format';
import { failed, toast } from '@/lib/toast';
import type { Pack } from '@/lib/types';
import { AsyncButton, confirmDialog, Dialog, openDialog, Spinner } from '@/components/ui';
import { download, readText, saveText } from './actions';
import { extension } from './icons';

const LANGUAGES: Record<string, () => Extension> = {
  json, json5: json, mcmeta: json, js: javascript, mjs: javascript, ts: () => javascript({ typescript: true }), zs: javascript, css, html, xml, md: markdown, yml: yaml, yaml,
  toml: () => StreamLanguage.define(toml), cfg: () => StreamLanguage.define(properties), properties: () => StreamLanguage.define(properties), ini: () => StreamLanguage.define(properties),
  conf: () => StreamLanguage.define(properties), sh: () => StreamLanguage.define(shell), bat: () => StreamLanguage.define(shell)
};
const colors = HighlightStyle.define([
  { tag: [tags.comment, tags.meta], color: 'var(--text-faint)', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.propertyName, tags.tagName, tags.heading], color: 'var(--text)', fontWeight: '700' },
  { tag: [tags.string, tags.attributeValue], color: 'var(--text-muted)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--danger-strong)' }
]);
const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--bg-sunk)', color: 'var(--text)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '12px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--text-faint)', border: 'none', paddingLeft: '8px' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--glass)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--accent-soft) !important' },
  '.cm-selectionMatch, .cm-searchMatch': { backgroundColor: 'var(--glass-strong)', outline: '1px solid var(--border-strong)' },
  '.cm-searchMatch-selected': { backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' },
  '.cm-panels': { backgroundColor: 'var(--bg-raised)', color: 'var(--text)', borderBottom: '1px solid var(--border) !important' },
  '.cm-panel.cm-search': { padding: '10px 34px 10px 12px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
  '.cm-panel.cm-search br': { display: 'none' },
  '.cm-textfield': { backgroundColor: 'var(--bg-sunk)', border: '1px solid var(--border)', borderRadius: '6px', padding: '6px 10px', fontSize: '13px', margin: '0' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'transparent', border: '1px solid var(--border)', borderRadius: '6px', padding: '6px 10px', fontSize: '12px', margin: '0' }
}, { dark: true });
const FRENCH = EditorState.phrases.of({
  Find: 'Chercher', Replace: 'Remplacer', next: 'Suivant', previous: 'Précédent', all: 'Tout choisir', 'match case': 'Casse', 'by word': 'Mot entier', regexp: 'Regex', replace: 'Remplacer', 'replace all': 'Tout remplacer', close: 'Fermer'
});

export const openEditor = (pack: Pack, path: string) => openDialog(close => <Editor pack={pack} path={path} close={() => close(null)} />);

function Editor({ pack, path, close }: { pack: Pack; path: string; close: () => void }) {
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const saved = useRef({ text: '', sha: '', crlf: false });
  const save = useRef<() => Promise<boolean>>(async () => false);
  const write = pack.access.write;

  save.current = async () => {
    const editor = view.current;
    if (!editor || !write) return false;
    const content = editor.state.doc.toString();
    if (content === saved.current.text) return true;
    const output = saved.current.crlf ? content.replace(/\n/g, '\r\n') : content;
    setSaving(true);
    try {
      let result;
      try { result = await saveText(pack, path, output, saved.current.sha); }
      catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'changed') throw error;
        const replace = await confirmDialog({ title: 'Fichier modifié ailleurs', action: 'Remplacer par ma version', text: 'Quelqu’un d’autre a enregistré ce fichier depuis que tu l’as ouvert. Ta version peut le remplacer : l’autre reste dans l’historique.' });
        if (!replace) return false;
        result = await saveText(pack, path, output);
      }
      saved.current = { ...saved.current, text: content, sha: result.sha256 };
      setDirty(editor.state.doc.toString() !== content);
      refreshPack(pack.id);
      toast('Fichier enregistré.');
      return true;
    } catch (error) { failed(error); return false; } finally { setSaving(false); }
  };

  useEffect(() => {
    let gone = false;
    readText(pack, path).then(({ text, sha }) => {
      if (gone || !host.current) return;
      const doc = text.replace(/\r\n/g, '\n');
      saved.current = { text: doc, sha, crlf: text.includes('\r\n') };
      const language = LANGUAGES[extension(path)];
      view.current = new EditorView({
        parent: host.current,
        state: EditorState.create({
          doc,
          extensions: [
            lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), history(), drawSelection(), indentOnInput(), bracketMatching(), highlightSelectionMatches(), search({ top: true }), FRENCH,
            syntaxHighlighting(colors), theme, EditorState.readOnly.of(!write), EditorState.tabSize.of(2), EditorView.lineWrapping, language ? language() : [],
            EditorView.contentAttributes.of({ 'aria-label': `Contenu de ${baseName(path)}`, spellcheck: 'false' }),
            keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { void save.current(); return true; } }, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
            EditorView.updateListener.of(update => { if (update.docChanged) setDirty(!update.state.doc.eq(EditorState.create({ doc: saved.current.text }).doc)); })
          ]
        })
      });
      setState('ready');
      view.current.focus();
    }, error => { if (!gone) setState({ error: (error as Error).message }); });
    return () => { gone = true; view.current?.destroy(); view.current = null; };
  }, [pack.id, path]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  const leave = async () => {
    if (!dirty) return close();
    const choice = await openDialog<'save' | 'drop'>(done => (
      <Dialog title="Garder tes changements ?" width={440} onClose={() => done(null)} footer={<><AsyncButton onClick={() => done('drop')}>Ne pas enregistrer</AsyncButton><AsyncButton primary data-autofocus onClick={() => done('save')}>Enregistrer</AsyncButton></>}>
        <p className="text-[15px] text-muted"><b className="text-text">{baseName(path)}</b> a changé et n’est pas encore enregistré.</p>
      </Dialog>
    ));
    if (choice === 'drop' || choice === 'save' && await save.current()) close();
  };
  return (
    <Dialog title={baseName(path)} width={1080} flush guard onClose={() => void leave()} footer={<>
      <span className="mr-auto min-w-0 truncate font-mono text-[12px] text-faint" title={path}>{path}</span>
      <IconButton label="Télécharger" size={40} onClick={() => void download(pack, [{ path, isDir: false }]).catch(failed)}><Download size={17} /></IconButton>
      {state === 'ready' && <IconButton label={keys('Chercher dans le fichier (⌘F)')} size={40} onClick={() => view.current && openSearchPanel(view.current)}><Search size={17} /></IconButton>}
      {write && <AsyncButton primary busy={saving} disabled={!dirty} onClick={() => save.current()}>Enregistrer</AsyncButton>}
    </>}>
      <div className="h-[min(680px,calc(100dvh-190px))]">
        {state === 'loading' && <div className="grid h-full place-items-center"><Spinner size={22} /></div>}
        {typeof state === 'object' && <p className="p-6 text-muted">{state.error}</p>}
        <div ref={host} className={state === 'ready' ? 'h-full' : 'hidden'} />
      </div>
    </Dialog>
  );
}
