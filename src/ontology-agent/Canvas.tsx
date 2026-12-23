import { useRef, useState, useEffect } from 'react';
import {
  Minus,
  Plus,
  Scan,
  UserRound,
  Database,
  Bot,
  Workflow,
  ShieldCheck,
  Server,
  FileText,
  MessageSquare,
} from 'lucide-react';
import { colors, positions, type Graph } from './model';

type Props = { graph: Graph; focus: string; pick: (id: string) => void; matches: string[] };
const icons = {
  Agents: Bot,
  People: UserRound,
  Records: FileText,
  Operations: Workflow,
  Governance: ShieldCheck,
  Systems: Server,
};
export default function Canvas({ graph, focus, pick, matches }: Props) {
  const { points, width, height } = positions(graph);
  const coords = new Map(graph.nodes.map((n, i) => [n.id, points[i]]));
  const board = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const drag = useRef<{ x: number; y: number }>();
  const { x: focusX, y: focusY } = coords.get(focus)!;
  useEffect(() => {
    const el = board.current;

    if (!el) return;
    const left = el.scrollWidth / 2 + focusX * scale;
    const top = focusY * scale;
    if (
      left < el.scrollLeft + 112 * scale ||
      left > el.scrollLeft + el.clientWidth - 112 * scale ||
      top < el.scrollTop + 40 * scale ||
      top > el.scrollTop + el.clientHeight - 40 * scale
    )
      el.scrollTo({ left: left - el.clientWidth / 2, top: top - el.clientHeight / 2 });
  }, [focusX, focusY, scale, focus]);
  const nearby = new Set([focus]);
  const paths = graph.edges.map(({ source, target, label, feedback }, i) => {
    const a = coords.get(source)!,
      b = coords.get(target)!;
    const active = source === focus || target === focus;
    if (active) {
      nearby.add(source);
      nearby.add(target);
    }
    const back = b.y <= a.y;
    const outer = back || b.y - a.y > 138;
    const side = back ? 1 : -1;
    const x = side * (width / 2 - 24);
    const y = (a.y + b.y) / 2;
    const d = outer
      ? `M${a.x} ${a.y + 34} v25 H${x} V${b.y - 59} H${b.x} v23`
      : `M${a.x} ${a.y + 34} C${a.x} ${y + 10} ${b.x} ${y - 10} ${b.x} ${b.y - 36}`;
    const tx = outer ? x : (a.x + b.x) / 2;
    const w = label.length * 7 + 18;
    return (
      <g key={i}>
        <path
          d={d}
          stroke={active ? '#047d73' : '#95a8b7'}
          fill="none"
          strokeWidth={active ? 2.6 : 1.7}
          strokeDasharray={feedback ? '5 5' : undefined}
          markerEnd="url(#flow-end)"
        />
        <g transform={`translate(${tx} ${y}) rotate(${outer ? -90 : 0})`}>
          <rect x={-w / 2} y="-11" width={w} height="22" rx="7" fill={active ? '#d8f5ec' : '#f1f5f7'} />
          <text
            y="4"
            fontSize="12"
            fontWeight="600"
            textAnchor="middle"
            fill={active ? '#06685f' : '#47596e'}
          >
            {label}
          </text>
        </g>
      </g>
    );
  });
  return (
    <div className="oc-stage">
      <div
        ref={board}
        className="oc-board"
        onPointerDown={(e) => {
          if (e.pointerType === 'touch' || (e.target as Element).closest('[role=button]')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX + e.currentTarget.scrollLeft,
            y: e.clientY + e.currentTarget.scrollTop,
          };
        }}
        onPointerMove={(e) => {
          if (drag.current) e.currentTarget.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY);
        }}
        onLostPointerCapture={() => (drag.current = undefined)}
      >
        <svg
          aria-label="Agent communication flow"
          style={{ display: 'block', margin: 'auto', maxWidth: 'none' }}
          width={width * scale}
          height={height * scale}
          viewBox={`${-width / 2} 0 ${width} ${height}`}
        >
          <defs>
            <marker
              id="flow-end"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10Z" fill="#58867f" />
            </marker>
          </defs>
          {paths}
          {graph.nodes.map(({ id, label, kind, system, attributes }, i) => {
            const active = id === focus;
            const color = colors[kind];
            const Icon = id === 'response' ? MessageSquare : system === 'Database' ? Database : icons[kind];
            const type =
              system ||
              {
                Agents: 'Agent',
                People: 'Person',
                Operations: 'Action',
                Records: 'Record',
                Governance: 'Policy',
                Systems: 'System',
              }[kind];
            const tag = kind === 'Systems' ? type + ' · ' + (attributes[1] || '') : type;
            return (
              <g
                key={id}
                className="oc-node"
                role="button"
                tabIndex={0}
                aria-label={label}
                aria-pressed={active}
                transform={`translate(${points[i].x} ${points[i].y})`}
                onClick={() => pick(id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick(id);
                  }
                }}
              >
                <title>{label}</title>
                <rect
                  x="-109"
                  y="-33"
                  width="218"
                  height="66"
                  rx="13"
                  fill={active ? color : '#fff'}
                  stroke={nearby.has(id) ? color : '#cbd7df'}
                  strokeWidth={active ? 2 : 1.2}
                />
                <rect
                  x="-98"
                  y="-19"
                  width="38"
                  height="38"
                  rx="11"
                  fill={active ? 'white' : color}
                  opacity=".13"
                />
                <Icon x={-90} y={-11} size={22} color={active ? 'white' : color} />
                <text x="-50" y="-7" fontSize="11" fill={active ? 'white' : color} fontWeight="600">
                  {tag.slice(0, 26)}
                </text>
                <text
                  x="-50"
                  y="14"
                  fontSize="14"
                  fontWeight="600"
                  fill={active ? 'white' : '#1b3145'}
                  textLength={label.length > 18 ? 149 : undefined}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {label.length > 24 ? label.slice(0, 23) + '…' : label}
                </text>
                {matches.includes(id) && <circle cx="96" cy="-21" r="3" fill={active ? 'white' : color} />}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="oc-controls">
        <button aria-label="Zoom out" onClick={() => setScale(Math.max(0.2, scale / 1.2))}>
          <Minus size={14} />
        </button>
        <button
          onClick={() => {
            const el = board.current!;
            setScale(Math.min(el.clientWidth / width, el.clientHeight / height));
            el.scrollTo(0, 0);
          }}
        >
          <Scan size={14} />
          Fit
        </button>
        <button onClick={() => setScale(1)}>{Math.round(scale * 100)}%</button>
        <button aria-label="Zoom in" onClick={() => setScale(Math.min(2, scale * 1.2))}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}
