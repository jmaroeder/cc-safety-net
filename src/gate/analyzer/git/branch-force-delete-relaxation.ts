import { isBranchMergedIntoDefaultBranch } from '@/core/git/merged-branch';
import { type GitRuleMatch, matchesGitLongOption } from './rules';
import {
  getMergedBranchRelaxationRepository,
  type GitAnalyzeOptions,
  type GitRelaxation,
} from './worktree-relaxation';

const SHELL_METACHARACTERS = /[$`|;&><(){}[\]*?~!#]/;

export function getBranchForceDeleteMergedRelaxationForMatch(
  tokens: readonly string[],
  match: GitRuleMatch,
  options: GitAnalyzeOptions,
): GitRelaxation | null {
  if (match.id !== 'git.branch-force-delete') return null;
  const repository = getMergedBranchRelaxationRepository(tokens, options);
  if (repository === null) return null;

  const branches = parseExplicitBranchForceDelete(tokens);
  if (branches === null) return null;

  return branches.every((branch) =>
    isBranchMergedIntoDefaultBranch(repository.repositoryRoot, null, branch),
  )
    ? {
        kind: 'branch-force-delete-merged',
        originalReason: match.reason,
        gitCwd: repository.gitCwd,
      }
    : null;
}

function parseExplicitBranchForceDelete(tokens: readonly string[]): string[] | null {
  if (tokens[0] !== 'git' || tokens[1] !== 'branch') return null;
  let deleting = false;
  let forcing = false;
  const branches: string[] = [];
  for (const token of tokens.slice(2)) {
    if (token.length === 0) continue;
    if (token === '-D') {
      deleting = true;
      forcing = true;
      continue;
    }
    if (token === '-d' || matchesGitLongOption(token, '--delete')) {
      deleting = true;
      continue;
    }
    if (token === '-f' || matchesGitLongOption(token, '--force')) {
      forcing = true;
      continue;
    }
    if (token.startsWith('-') || SHELL_METACHARACTERS.test(token)) return null;
    branches.push(token);
  }
  if (!deleting || !forcing || branches.length === 0) return null;
  return branches;
}
