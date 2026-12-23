import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Network, Expand, Minimize, Pencil, Plus, Link2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { buildGraph, colors, type Graph, type Kind } from './model';
import Canvas from './Canvas';
import './ontology.css';

type Props = {
  draft: Parameters<typeof buildGraph>[0];
  domain: string;
  selected: ReadonlySet<string>;
  example?: Parameters<typeof buildGraph>[3];
  catalogue: Parameters<typeof buildGraph>[4];
  prompt: string;
};

export default function Ontology(props: Props) {
  const graph = buildGraph(props.draft, props.domain, props.selected, props.example, props.catalogue);
  const fingerprint = JSON.stringify(graph)
    .split('')
    .reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const storageKey = 'studio-ontology-v1-' + fingerprint;
  return <Editor key={storageKey} original={graph} storageKey={storageKey} {...props} />;
}

function Editor({
  original,
  storageKey,
  draft,
  domain,
  prompt,
  selected,
  example,
}: Props & { original: Graph; storageKey: string }) {
  const [graph, setGraph] = useState(original);
  const [focus, setFocus] = useState(original.nodes[0].id);
  const [expanded, expand] = useState(false);
  const [visible, show] = useState(true);
  const [mode, setMode] = useState<'edit' | 'add' | 'link'>();
  const node = graph.nodes.find((n) => n.id === focus)!;
  const edges = graph.edges.filter((e) => e.source === focus || e.target === focus);
  const matches = graph.nodes.filter((n) =>
    n.label
      .toLowerCase()
      .split(/\W+/)
      .some((word) => word.length > 3 && prompt.toLowerCase().includes(word)),
  );
  function pick(id: string) {
    setFocus(id);
    show(true);
    setMode(undefined);
  }
  function restore(saved: boolean) {
    try {
      const raw = saved && localStorage.getItem(storageKey);
      if (saved && !raw) return toast.info('No local copy for this draft yet.');
      setGraph(raw ? JSON.parse(raw) : original);
      pick(original.nodes[0].id);
    } catch {
      toast.error('Could not read the local copy.');
    }
  }
  const controls = (
    <div className="oc-actions">
      <button
        onClick={() => {
          show(true);
          setMode('add');
        }}
      >
        <Plus size={15} /> Add node
      </button>
      <button
        onClick={() => {
          show(true);
          setMode('link');
        }}
      >
        <Link2 size={15} /> Connect
      </button>
      <button onClick={() => show(!visible)}>{visible ? 'Hide' : 'Show'} details</button>
      <button onClick={() => expand(!expanded)}>
        {expanded ? <Minimize size={15} /> : <Expand size={15} />}
        {expanded ? 'Collapse' : 'Expand'}
      </button>
    </div>
  );
  const panel = (
    <section
      className={'oc ' + (expanded ? 'oc-full' : '')}
      aria-label="Agent ontology"
      onKeyDown={(e) => {
        if (e.key === 'Escape') expand(false);
      }}
    >
      <header>
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-teal-700 text-white p-3">
            <Network size={21} />
          </span>
          <div>
            <h2>
              {draft.name} <small> · {domain}</small>
            </h2>
            <p>{draft.understanding}</p>
          </div>
        </div>
        <div className="oc-actions">
          <button onClick={() => restore(true)}>Load copy</button>
          <button
            className="oc-primary"
            onClick={() => {
              try {
                localStorage.setItem(storageKey, JSON.stringify(graph));
                toast.success('Graph saved in this browser.');
              } catch {
                toast.error('Could not save the graph locally.');
              }
            }}
          >
            Save local copy
          </button>
          <button
            title="Reset graph to draft"
            aria-label="Reset graph to draft"
            onClick={() => restore(false)}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </header>
      <div className="oc-context">
        <strong>{example ? 'Simulated workflow' : 'Draft connections'}</strong>
        <span>
          {example ? 'Illustrative systems and outcomes' : 'Available routes · execution order unspecified'}
        </span>
        {(matches.length ? matches : graph.nodes.slice(0, 1)).map((n) => (
          <button key={n.id} onClick={() => pick(n.id)}>
            {n.label}
          </button>
        ))}
      </div>
      <div className={'oc-grid ' + (visible ? '' : 'oc-wide')}>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3>How it works</h3>
              <small>
                {graph.nodes.length} nodes · {graph.edges.length} connections
              </small>
            </div>
            {controls}
          </div>
          <Canvas graph={graph} focus={focus} pick={pick} matches={matches.map((n) => n.id)} />
          <div className="mt-3 flex flex-wrap gap-3">
            {Object.entries(colors).map(([kind, color]) => (
              <small key={kind}>
                <i style={{ background: color }} />
                {kind}
              </small>
            ))}
          </div>
        </div>
        {visible && (
          <aside key={focus + (mode || '')}>
            <article>
              <button
                className="float-right"
                aria-label="Edit selected concept"
                onClick={() => setMode('edit')}
              >
                <Pencil size={14} />
              </button>
              <small>STEP DETAILS</small>
              <h2>
                <i style={{ background: colors[node.kind] }} />
                {node.label}
              </h2>
              {mode ? (
                <form
                  key={mode + focus}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    const read = (k: string) => String(data.get(k) || '').trim();
                    const id = mode === 'add' ? crypto.randomUUID() : focus;
                    const concept = {
                      ...node,
                      id,
                      label: read('label'),
                      kind: read('kind') as Kind,
                      description: read('description'),
                      attributes: read('attrs')
                        .split(',')
                        .map((v) => v.trim())
                        .filter(Boolean),
                      example: read('example'),
                      system: read('system'),
                    };
                    if (mode !== 'link' && !concept.label) return toast.error('Enter a node name.');
                    const edge = {
                      source: focus,
                      target: mode === 'link' ? read('target') : id,
                      label: read('verb'),
                      count: read('count'),
                    };
                    if (
                      mode !== 'edit' &&
                      (!edge.label ||
                        graph.edges.some(
                          (r) => r.source === focus && r.target === edge.target && r.label === edge.label,
                        ))
                    )
                      return toast.error('Enter a new relationship.');
                    setGraph({
                      nodes:
                        mode === 'add'
                          ? [...graph.nodes, concept]
                          : mode === 'edit'
                            ? graph.nodes.map((n) => (n.id === focus ? concept : n))
                            : graph.nodes,
                      edges: mode === 'edit' ? graph.edges : [...graph.edges, edge],
                    });
                    pick(edge.target);
                  }}
                >
                  <h3>
                    {mode === 'edit'
                      ? 'Edit concept'
                      : mode === 'add'
                        ? 'Create connected node'
                        : 'Connect to another node'}
                  </h3>
                  {mode !== 'link' && (
                    <>
                      <label>
                        Group
                        <select name="kind" defaultValue={mode === 'edit' ? node.kind : 'Records'}>
                          {Object.keys(colors).map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </label>
                      {Object.entries({
                        label: node.label,
                        description: node.description,
                        attrs: node.attributes.join(', '),
                        example: node.example,
                        system: node.system,
                      }).map(([key, value]) => (
                        <label key={key}>
                          {key === 'attrs' ? 'Attributes (comma separated)' : key}
                          <input
                            name={key}
                            required={key === 'label'}
                            defaultValue={mode === 'edit' ? value : ''}
                          />
                        </label>
                      ))}
                    </>
                  )}
                  {mode === 'link' && (
                    <label>
                      Target
                      <select name="target">
                        {graph.nodes
                          .filter((n) => n.id !== focus)
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.label}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {mode !== 'edit' && (
                    <>
                      <label>
                        Relationship from {node.label}
                        <input required name="verb" maxLength={24} placeholder="depends on" />
                      </label>
                      <label>
                        Cardinality
                        <select name="count">
                          {['1 : many', '1 : 1', 'many : 1', 'many : many'].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  <button className="oc-primary">Apply</button>{' '}
                  <button type="button" onClick={() => setMode(undefined)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <p>{node.description}</p>
                  {!!node.attributes.length && (
                    <>
                      <small>{node.kind === 'People' ? 'REQUEST FIELDS' : 'DETAILS'}</small>
                      <div>
                        {node.attributes.map((v, i) => (
                          <code key={i}>{v}</code>
                        ))}
                      </div>
                    </>
                  )}
                  {node.example && (
                    <>
                      <small>EXAMPLE</small>
                      <p>{node.example}</p>
                    </>
                  )}
                  {node.system && (
                    <>
                      <small>SOURCE SYSTEM</small>
                      <p>{node.system}</p>
                    </>
                  )}
                </>
              )}
            </article>
            <article>
              <h3>Communication · {edges.length}</h3>
              {edges.map((e, i) => {
                const out = e.source === focus;
                const other = graph.nodes.find((n) => n.id === (out ? e.target : e.source))!;
                return (
                  <button className="oc-edge" key={i} onClick={() => pick(other.id)}>
                    <i style={{ background: colors[other.kind] }} />
                    {other.label}
                    <small className="block">
                      {out ? '→ Sends' : '← Receives'} · {e.label} {e.count && ' · ' + e.count}
                    </small>
                  </button>
                );
              })}
            </article>
          </aside>
        )}
      </div>
      <footer>
        Design preview · Save locally before changing the draft. Graph edits do not change runtime behavior.
        <details>
          <summary>View draft and ontology JSON</summary>
          <pre className="whitespace-pre-wrap break-words">
            {JSON.stringify({ domain, ...draft, selectedTools: [...selected], graph }, null, 2)}
          </pre>
        </details>
      </footer>
    </section>
  );
  return expanded ? createPortal(panel, document.body) : panel;
}
