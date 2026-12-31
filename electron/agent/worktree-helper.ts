import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileAsync, safeId } from "./memory-manager.js";

export interface WorktreeCreateResult {
  ok: boolean;
  repoRoot?: string;
  worktreePath?: string;
  branch?: string;
  error?: string;
}

function expandHomePath(rawPath: string): string {
  const trimmed = (rawPath || "").trim().replace(/^["']|["']$/g, "");
  if (!trimmed) return "";
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/")) return path.join(os.homedir(), trimmed.slice(2));
  return path.resolve(trimmed);
}

/**
 * Creates an isolated git worktree + branch (`was/sub-<id>`) for a coding Subagent so parallel
 * background tasks never step on the user's main working tree or uncommitted edits.
 */
export async function createSubagentWorktree(
  rawRepoPath: string,
  subId: string,
  worktreesRoot: string
): Promise<WorktreeCreateResult> {
  const expanded = expandHomePath(rawRepoPath);
  if (!expanded || !fs.existsSync(expanded)) {
    return { ok: false, error: `仓库路径不存在：${rawRepoPath || "(空)"}` };
  }

  let repoRoot = "";
  try {
    const { stdout } = await execFileAsync("git", ["-C", expanded, "rev-parse", "--show-toplevel"], {
      timeoutMs: 8000,
    });
    repoRoot = stdout.trim();
  } catch (err) {
    return {
      ok: false,
      error: `目录不是有效的 Git 仓库 (${err instanceof Error ? err.message : String(err)})`,
    };
  }

  if (!repoRoot) {
    return { ok: false, error: "无法解析 Git 仓库根目录" };
  }

  try {
    await execFileAsync("git", ["-C", repoRoot, "rev-parse", "--verify", "HEAD"], {
      timeoutMs: 8000,
    });
  } catch {
    return { ok: false, error: "Git 仓库尚无初始提交 (HEAD 不存在)，无法创建 worktree" };
  }

  await fsp.mkdir(worktreesRoot, { recursive: true, mode: 0o700 });
  const slug = safeId(subId).replace(/^sub-/, "").slice(0, 16) || crypto.randomBytes(3).toString("hex");
  let branch = `was/sub-${slug}`;
  let worktreePath = path.join(worktreesRoot, `wt-${slug}`);

  // Ensure unique branch & folder even on repeated follow-ups or collisions
  if (fs.existsSync(worktreePath)) {
    const suffix = crypto.randomBytes(2).toString("hex");
    branch = `was/sub-${slug}-${suffix}`;
    worktreePath = path.join(worktreesRoot, `wt-${slug}-${suffix}`);
  } else {
    try {
      await execFileAsync("git", ["-C", repoRoot, "show-ref", "--verify", `refs/heads/${branch}`], {
        timeoutMs: 5000,
      });
      const suffix = crypto.randomBytes(2).toString("hex");
      branch = `was/sub-${slug}-${suffix}`;
      worktreePath = path.join(worktreesRoot, `wt-${slug}-${suffix}`);
    } catch {
      // Branch does not exist yet — expected path
    }
  }

  try {
    await execFileAsync(
      "git",
      ["-C", repoRoot, "worktree", "add", "-b", branch, worktreePath, "HEAD"],
      { timeoutMs: 25_000 }
    );
    return {
      ok: true,
      repoRoot,
      worktreePath,
      branch,
    };
  } catch (err) {
    return {
      ok: false,
      error: `创建 git worktree 失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function removeSubagentWorktree(
  repoRoot: string,
  worktreePath: string
): Promise<boolean> {
  if (!repoRoot || !worktreePath) return false;
  try {
    await execFileAsync("git", ["-C", repoRoot, "worktree", "remove", "--force", worktreePath], {
      timeoutMs: 15_000,
    });
    return true;
  } catch {
    return false;
  }
}
