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
  // Optional, LLM-narrated review layer (absent in raw analyzer output).
  apiImpact?: ApiImpact | null; // does this change the API / observable behaviour?
  suggestion?: string | null; // advisory "a better way to write it" note
  risks?: Risk[] | null; // downstream files/functions this change may break or alter
}

export interface ApiImpact {
  breaking: boolean;
  text: string;
}

export type RiskSeverity = 'high' | 'medium' | 'low';

export interface Risk {
  node: string; // graph/file id the risk lands on (matches graph.nodes[].id / files key)
  severity: RiskSeverity;
  note: string; // explanation of the negative / behavioural impact
}

export interface Pr {
  number: number;
  title: string;
  branch: string;
  description: string;
  summary?: string | null; // optional LLM overview of what the PR does + the behaviour change
}

export type FindingKind =
  | 'contract-delta'
  | 'unupdated-caller'
  | 'side-effect'
  | 'coverage-gap'
  | 'behavioural-regression';
export type FindingSource = 'deterministic' | 'inferred';
export type Confidence = 'high' | 'medium' | 'low';

export interface Evidence {
  file: string;
  line: number;
  snippet: DiffLine[];
}

export type FindingDetail =
  | { kind: 'contract-delta'; was: string; now: string; breaking: boolean }
  | { kind: 'unupdated-caller'; expected: string; actual: string }
  | { kind: 'side-effect'; category: 'module-state' | 'env' | 'io' | 'throw'; direction: 'added' | 'removed' | 'modified' }
  | { kind: 'coverage-gap'; state: 'never-tested' | 'test-removed' }
  | { kind: 'behavioural-regression' };

export interface Finding {
  id: string;
  kind: FindingKind;
  source: FindingSource;
  changeId: string;
  node: string;
  severity: RiskSeverity;
  confidence: Confidence;
  title: string;
  evidence: Evidence[];
  detail: FindingDetail;
  explanation?: string | null;
}

// A narrative chapter: a group of changes that share an intent, in causal reading order.
// Produced by narration, validated in merge (exhaustive+disjoint partition of changes[],
// causal clusters never split, severity derived not authored). Optional — absent => flat spine.
export interface Chapter {
  id: string;                     // 'CH1', 'CH2', … in final reading order
  title: string;                  // the intent, a few words
  summary: string;                // 1–2 sentences: what it does + why
  changeIds: string[];            // member changes, in causal order (parent before ripples)
  severity: RiskSeverity | null;  // max severity across members (drives the chapter risk dot)
}

// A logical block: an intent-coherent group of a single file's change-units, with an
// explanation. Produced by narration, validated in merge (per-file partition, single-file,
// leftovers → an "Other edits" block). Optional — absent => a file lists its changes flat.
export interface Block {
  id: string;           // 'B1', 'B2', …
  file: string;         // repo-relative path; every member change lives in this file
  title: string;        // the logical edit, a few words
  explanation: string;  // 1–2 sentences: what this block does
  changeIds: string[];  // member change-units, in line/causal order
}

export interface Changeset {
  pr: Pr;
  graph: Graph;
  files: Record<string, FileModel>;
  changes: Change[];
  findings?: Finding[];
  chapters?: Chapter[];
  blocks?: Block[];
}
