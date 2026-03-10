import simpleGit from "simple-git";
import * as fs from "fs/promises";
import * as path from "path";

export async function cloneRepo(repoUrl: string, sessionId: string): Promise<string> {
  const localPath = path.join("/tmp", "vibe-gate", sessionId);
  await fs.mkdir(localPath, { recursive: true });
  
  const git = simpleGit();
  await git.clone(repoUrl, localPath, ["--depth", "1"]);
  
  return localPath;
}

export async function cleanupRepo(sessionId: string): Promise<void> {
  const localPath = path.join("/tmp", "vibe-gate", sessionId);
  try {
    await fs.rm(localPath, { recursive: true, force: true });
  } catch (err) {
    console.error(`Failed to cleanup ${localPath}:`, err);
  }
}
