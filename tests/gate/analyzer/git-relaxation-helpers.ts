import { expect } from 'bun:test';
import { analyzeGitRule, type GitRuleMatch } from '@/gate/analyzer/git/rules';
import type { GitAnalyzeOptions, GitRelaxation } from '@/gate/analyzer/git/worktree-relaxation';
import { pairedEnvironments } from '../../core/differential-inputs';

export function argvOf(line: string): string[] {
  return line.split(/\s+/).filter((word) => word.length > 0);
}

export const noPath = () => false;

export interface GitRelaxationRowOptions {
  variables?: Record<string, string>;
  assignments?: ReadonlyMap<string, string>;
  cwd?: string;
  worktreeMode?: boolean;
  dynamicArguments?: boolean;
}

export interface GitRelaxationMatrixRow {
  readonly line: string;
  readonly options?: GitRelaxationRowOptions;
  readonly relaxed: boolean;
}

export function expectGitRelaxationMatrix(
  rows: readonly GitRelaxationMatrixRow[],
  relaxationFor: (line: string, options?: GitRelaxationRowOptions) => GitRelaxation | null,
  expected: { kind: GitRelaxation['kind']; reason: string; gitCwd: string },
): void {
  for (const row of rows) {
    const relaxation = relaxationFor(row.line, row.options);
    expect(relaxation !== null, row.line).toBe(row.relaxed);
    if (row.relaxed) {
      expect(relaxation?.kind).toBe(expected.kind);
      expect(relaxation?.originalReason).toContain(expected.reason);
      expect(relaxation?.gitCwd).toBe(expected.gitCwd);
    }
  }
}

export function makeGitRelaxationRunner(
  relax: (argv: string[], match: GitRuleMatch, options: GitAnalyzeOptions) => GitRelaxation | null,
  fixture: { rootDir: string; linkedWorktree: string },
) {
  return (line: string, options: GitRelaxationRowOptions = {}) => {
    const argv = argvOf(line);
    const match = analyzeGitRule(argv, noPath);
    if (!match) throw new Error(`expected a rule for ${line}`);
    return relax(argv, match, {
      environment: pairedEnvironments(options.variables ?? {}, fixture.rootDir),
      cwd: options.cwd ?? fixture.linkedWorktree,
      envAssignments: options.assignments,
      worktreeMode: options.worktreeMode ?? true,
      dynamicArguments: options.dynamicArguments,
    });
  };
}
