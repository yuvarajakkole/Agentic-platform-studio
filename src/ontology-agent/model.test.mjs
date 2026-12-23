import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarios } from './example.ts';
import { buildGraph, positions } from './model.ts';

for (const sample of scenarios) {
  test(sample.domain + ' has a fully connected graph with valid endpoints', () => {
    const { nodes, edges } = buildGraph(sample.draft, sample.domain, new Set(), sample);
    const ids = new Set(nodes.map((n) => n.id));
    assert.equal(ids.size, nodes.length);
    for (const e of edges) assert.ok(ids.has(e.source) && ids.has(e.target));
    const seen = new Set(['person']);
    for (const id of seen)
      for (const e of edges) {
        if (e.source === id) seen.add(e.target);
        if (e.target === id) seen.add(e.source);
      }
    assert.deepEqual(seen, ids);
    const reached = new Set(['person']);
    for (const id of reached) for (const edge of edges) if (edge.source === id) reached.add(edge.target);
    assert.ok(reached.has('response'));
    const { points } = positions({ nodes, edges });
    for (const [i, p] of points.entries())
      for (const q of points.slice(i + 1)) {
        assert.ok(Math.abs(p.x - q.x) >= 218 || Math.abs(p.y - q.y) >= 66);
      }
    for (const edge of edges.filter((e) => !e.feedback)) {
      assert.ok(
        points[nodes.findIndex((n) => n.id === edge.source)].y <
          points[nodes.findIndex((n) => n.id === edge.target)].y,
      );
    }
  });
}
function example(domain) {
  const s = scenarios.find((s) => s.domain === domain);
  return buildGraph(s.draft, domain, new Set(), s);
}
test('telecom advisor receives usage and offer results', () => {
  const graph = example('Telecom');
  assert.deepEqual(
    graph.edges.filter((e) => e.target === 'cap3').map((e) => e.source),
    ['m1', 'm2', 'rule'],
  );
  assert.equal(graph.nodes.filter((n) => n.system === 'MCP').length, 4);
});
test('retail verifies ownership before order lookup and has only one agent', () => {
  const { nodes, edges } = example('Retail');
  assert.equal(nodes.filter((n) => n.kind === 'Agents').length, 1);
  assert.deepEqual(
    edges.filter((e) => e.target === 'orders').map((e) => e.source),
    ['rule'],
  );
  assert.ok(!edges.some((e) => e.source === 'stop'));
});
test('examples have distinct communication routes', () => {
  const routes = scenarios.map((s) =>
    example(s.domain)
      .edges.map((e) => e.source + '>' + e.target)
      .sort()
      .join(','),
  );
  assert.equal(new Set(routes).size, 8);
  assert.ok(example('Healthcare').edges.some((e) => e.feedback && e.source === 'calendar'));
  assert.ok(example('Government').edges.some((e) => e.feedback && e.source === 'response'));
});
test('live metadata and missing tools are represented without credentials or invented systems', () => {
  const draft = {
    ...scenarios[0].draft,
    capabilities: [{ label: 'Lookup', description: 'Read', tool: 'search' }],
  };
  const tools = [
    { name: 'search', toolType: 'tmf_api', headers: { Authorization: 'secret' }, url: 'private' },
  ];
  const graph = buildGraph(draft, 'Telecom', new Set(['search']), undefined, tools);
  assert.equal(graph.nodes.find((n) => n.id === 'tool:search').system, 'TMF API');
  assert.ok(graph.edges.some((e) => e.source === 'cap0' && e.label === 'Calls'));
  assert.doesNotMatch(JSON.stringify(graph), /secret|private|MCP|Database/);
  const missing = buildGraph(draft, 'Telecom', new Set(['search']));
  assert.ok(missing.edges.some((e) => e.label === 'Needs tool'));
  assert.ok(!missing.edges.some((e) => e.label === 'Tool result'));
});
test('layout terminates with a custom cycle', () => {
  const graph = example('Banking');
  graph.edges.push({ source: 'response', target: 'person', label: 'retry' });
  assert.equal(positions(graph).points.length, graph.nodes.length);
});
