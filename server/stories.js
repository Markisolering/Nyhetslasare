// Grupperar artiklar som handlar om samma händelse, så att appen kan signalera
// när många medier rapporterar om samma sak.
// Två signaler slås ihop: AI:ns "story"-etikett och likhet mellan rubrikernas ord
// (det senare fungerar även utan AI).

const STOP = new Set(
  `och att det som en på är av för med till den har de inte om ett han hon men var
  sig så kan när från vid nu ska efter ut upp hade blir blev mot även eller där
  alla vill över nya ny nytt sin sina sitt detta denna dessa här får får efter
  the a an of to in on for and is are was with at by from as it its this that be
  has have after new says say said will into over about how why what who`
    .split(/\s+/)
    .filter(Boolean),
);

function words(title) {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / Math.min(a.size, b.size);
}

export function buildStories(items, { windowHours = 48 } = {}) {
  const cutoff = Date.now() - windowHours * 3600e3;
  const recent = items.filter(
    (i) => new Date(i.published).getTime() > cutoff && i.ai?.verdict !== "irrelevant",
  );

  // union-find
  const parent = recent.map((_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const union = (a, b) => (parent[find(a)] = find(b));

  const byStory = new Map();
  recent.forEach((item, k) => {
    const s = item.ai?.story?.toLowerCase();
    if (!s) return;
    if (byStory.has(s)) union(k, byStory.get(s));
    else byStory.set(s, k);
  });

  const wordSets = recent.map((i) => words(i.title));
  for (let a = 0; a < recent.length; a++) {
    for (let b = a + 1; b < recent.length; b++) {
      if (recent[a].sourceName === recent[b].sourceName) continue;
      if (wordSets[a].size >= 3 && wordSets[b].size >= 3 && similarity(wordSets[a], wordSets[b]) >= 0.6) {
        union(a, b);
      }
    }
  }

  const groups = new Map();
  recent.forEach((item, k) => {
    const root = find(k);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(item);
  });

  const stories = [];
  const itemToStory = new Map();
  for (const [root, group] of groups) {
    const sources = [...new Set(group.map((i) => i.sourceName))];
    if (sources.length < 2) continue;
    group.sort((a, b) => new Date(b.published) - new Date(a.published));
    const labelCounts = new Map();
    for (const i of group) if (i.ai?.story) labelCounts.set(i.ai.story, (labelCounts.get(i.ai.story) || 0) + 1);
    const label = [...labelCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || group[0].title;
    const story = {
      id: String(root) + "-" + group[0].id,
      label,
      sourceCount: sources.length,
      sources,
      regions: [...new Set(group.map((i) => i.region))],
      latest: group[0].published,
      earliest: group[group.length - 1].published,
      items: group.map((i) => ({
        id: i.id,
        title: i.title,
        link: i.link,
        sourceName: i.sourceName,
        published: i.published,
      })),
    };
    stories.push(story);
    for (const i of group) itemToStory.set(i.id, story);
  }
  stories.sort((a, b) => b.sourceCount - a.sourceCount || new Date(b.latest) - new Date(a.latest));
  return { stories, itemToStory };
}
