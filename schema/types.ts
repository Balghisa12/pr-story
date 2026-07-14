export type DiffTag = 'ctx' | 'add' | 'del';
export type ChangeType = 'primary' | 'derived' | 'inferred';
export type WhySource = 'pr' | 'commit' | 'causal' | 'inferred';
export type FileKind = 'entry' | 'route' | 'job' | 'service' | 'db' | 'test' | 'migration';
export type ChangeKind = 'signature' | 'new' | 'callsite' | 'test' | 'migration' | 'refactor';
export type Edge = [string, string];

export interface DiffLine {
  t: DiffTag;
  text: string;
  n?: number | null;
}

export interface CallSite {
  where: string;
  file: string;
  snippet: DiffLine[];
}

export interface TouchedLine {
  range: string;
  changeId: string;
  note: string;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: FileKind;
}

export interface Graph {
  nodes: GraphNode[];
  edges: Edge[];
}

export interface FileModel {
  name: string;
  path: string;
  kind: FileKind;
  role: string | null;
  lines: TouchedLine[];
  calls: string[];
  calledBy: string[];
  changes: string[];
  reach: string[];
}

export interface Change {
  id: string;
  symbol: string;
  file: string;
  kind: ChangeKind;
  type: ChangeType;
  parent: string | null;
  whySource: WhySource | null;
  why: string | null;
  diff: DiffLine[];
  callSites: CallSite[];
  impacted: string[];
  entryPoints: string[];
  relates: string[];
  focus: string;
  nodes: string[];
  edges: Edge[];
}

export interface Pr {
  number: number;
  title: string;
  branch: string;
  description: string;
}

export interface Changeset {
  pr: Pr;
  graph: Graph;
  files: Record<string, FileModel>;
  changes: Change[];
}
