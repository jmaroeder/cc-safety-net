import { isBranchMergedIntoDefaultBranch } from '@/core/git/merged-branch';
import type { GitRuleMatch } from './rules';
import {
  hasDynamicGitArgument,
  type GitAnalyzeOptions,
  type GitRelaxation,
} from './worktree-relaxation';
import {
  findGitRepositoryRoot,
  getGitExecutionContext,
  hasGitContextEnvOverride,
  mayRedirectGitRepository,
} from './worktree';

const SHELL_METACHARACTERS = /[$`|;&><(){}[\]*?~!#]/;

export function getPushDeleteMergedRelaxationForMatch(
  tokens: readonly string[],
  match: GitRuleMatch,
  options: GitAnalyzeOptions,
): GitRelaxation | null {
  if (match.id !== 'git.push-delete' || !options.worktreeMode) return null;
  if (hasGitContextEnvOverride(options.environment.env, options.envAssignments)) return null;
  if (options.dynamicArguments || hasDynamicGitArgument(tokens)) return null;

  const context = getGitExecutionContext(tokens, options.cwd, options.environment.paths);
  if (!context.gitCwd) return null;

  const facts = options.environment.worktreeFacts(context.gitCwd);
  const repositoryRoot = findGitRepositoryRoot(context.gitCwd, options.environment.paths);
  if (
    facts === null ||
    repositoryRoot === null ||
    mayRedirectGitRepository(
      tokens,
      context.gitCwd,
      repositoryRoot,
      options.environment,
      options.envAssignments,
    )
  ) {
    return null;
  }

  const parsed = parseExplicitPushDelete(tokens);
  if (parsed === null) return null;

  return parsed.branches.every((branch) =>
    isBranchMergedIntoDefaultBranch(repositoryRoot, parsed.remote, branch),
  )
    ? { kind: 'push-delete-merged', originalReason: match.reason, gitCwd: context.gitCwd }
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
