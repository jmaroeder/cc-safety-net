import { isBranchMergedIntoDefaultBranch } from '@/core/git/merged-branch';
import type { GitRuleMatch } from './rules';
import {
  getMergedBranchRelaxationRepository,
  type GitAnalyzeOptions,
  type GitRelaxation,
} from './worktree-relaxation';

const SHELL_METACHARACTERS = /[$`|;&><(){}[\]*?~!#]/;

export function getPushDeleteMergedRelaxationForMatch(
  tokens: readonly string[],
  match: GitRuleMatch,
  options: GitAnalyzeOptions,
): GitRelaxation | null {
  if (match.id !== 'git.push-delete') return null;
  const repository = getMergedBranchRelaxationRepository(tokens, options);
  if (repository === null) return null;

  const parsed = parseExplicitPushDelete(tokens);
  if (parsed === null) return null;

  return parsed.branches.every((branch) =>
    isBranchMergedIntoDefaultBranch(repository.repositoryRoot, parsed.remote, branch),
  )
    ? { kind: 'push-delete-merged', originalReason: match.reason, gitCwd: repository.gitCwd }
    : null;
}

function parseExplicitPushDelete(
  tokens: readonly string[],
): { remote: string; branches: string[] } | null {
  if (tokens[0] !== 'git' || tokens[1] !== 'push') return null;
  let deleting = false;
  const positional: string[] = [];
  for (const token of tokens.slice(2)) {
    if (token.length === 0) continue;
    if (token === '--delete' || token === '-d') {
      deleting = true;
      continue;
    }
    if (token.startsWith('-') || SHELL_METACHARACTERS.test(token)) return null;
    positional.push(token);
  }
  if (!deleting || positional.length < 2) return null;
  const [remote, ...branches] = positional;
  if (remote === undefined) return null;
  if (branches.some((branch) => branch.includes(':'))) return null;
  return { remote, branches };
}
