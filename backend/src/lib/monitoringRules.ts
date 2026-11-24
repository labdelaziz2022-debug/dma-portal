export interface RowCondition { column: string; value: string; match?: 'equals' | 'contains'; groupId?: string; priority?: 'standard' | 'star' }
export type NotificationPriority = 'none' | 'standard' | 'star';
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
function groupsFor(rules: readonly RowCondition[]): RowCondition[][] {
  const groups = new Map<string, RowCondition[]>();
  rules.forEach((rule, index) => { const key = rule.groupId || `legacy-${index}`; const group = groups.get(key) ?? []; group.push(rule); groups.set(key, group); });
  return [...groups.values()];
}
function normalizedRow(row: Record<string, unknown>): Map<string, string | null> {
  const values = new Map<string, string | null>();
  for (const [key, value] of Object.entries(row)) {
    const name = normalize(key);
    // Retain the original first-column-wins behavior for equivalent column names.
    if (!values.has(name)) values.set(name, value == null ? null : String(value).toLowerCase());
  }
  return values;
}
function conditionMatches(values: Map<string, string | null>, rule: RowCondition): boolean {
  const actual = values.get(normalize(rule.column));
  if (actual === undefined || actual === null) return false;
  const expected = rule.value.trim().toLowerCase();
  return rule.match === 'contains' ? actual.includes(expected) : actual === expected;
}
export function matchesCondition(row: Record<string, unknown>, rule: RowCondition): boolean { return conditionMatches(normalizedRow(row), rule); }
export function matchingGroups(row: Record<string, unknown>, rules: readonly RowCondition[]): RowCondition[][] {
  const values = normalizedRow(row);
  return groupsFor(rules).filter(group => group.every(rule => conditionMatches(values, rule)));
}
export const isMutedRow = (row: Record<string, unknown>, rules: readonly RowCondition[]) => matchingGroups(row, rules).length > 0;
export function notificationPriority(row: Record<string, unknown>, rules: readonly RowCondition[]): NotificationPriority {
  if (!rules.length) return 'standard';
  const matches = matchingGroups(row, rules);
  return matches.some(group => group.some(rule => rule.priority === 'star')) ? 'star' : matches.length ? 'standard' : 'none';
}
/** Compile group/column/value normalization once per query, then classify each row once. */
export function createRowEvaluator(notificationRules: readonly RowCondition[], muteRules: readonly RowCondition[]): (row: Record<string, unknown>) => { priority: NotificationPriority; muted: boolean } {
  const compile = (rules: readonly RowCondition[]) => groupsFor(rules).map(group => ({
    starred: group.some(rule => rule.priority === 'star'),
    conditions: group.map(rule => ({ column: normalize(rule.column), expected: rule.value.trim().toLowerCase(), contains: rule.match === 'contains' }))
  }));
  const notifications = compile(notificationRules), mutes = compile(muteRules);
  return row => {
    if (!notifications.length && !mutes.length) return { priority: 'standard', muted: false };
    const values = normalizedRow(row);
    const matches = (group: typeof notifications[number]) => group.conditions.every(condition => {
      const actual = values.get(condition.column);
      return actual !== undefined && actual !== null && (condition.contains ? actual.includes(condition.expected) : actual === condition.expected);
    });
    const matched = notifications.filter(matches);
    const priority: NotificationPriority = !notifications.length ? 'standard' : matched.some(group => group.starred) ? 'star' : matched.length ? 'standard' : 'none';
    return { priority, muted: mutes.some(matches) };
  };
}
