import { prisma } from "@/lib/db/client";
import { registerArtifact } from "@/lib/artifacts/store";
import {
  archiveWorkspaceFile,
  fileText,
  findWorkspaceFile,
  listWorkspaceFiles,
  MAX_WORKSPACE_FILE_BYTES,
  writeWorkspaceFile
} from "@/lib/files/workspace";
import type { AgentTool, ToolContext } from "./types";

/**
 * File tools work on the company's shared workspace (Postgres, versioned, visible in the file library), not on the
 * host disk. Everything an agent writes is a deliverable a person can open and review.
 */

const READ_LIMIT = 60_000;

async function runFor(ctx: ToolContext) {
  return prisma.run.findUnique({
    where: { sessionId: ctx.sessionId },
    select: { id: true, rootRunId: true, taskId: true, planId: true, kind: true }
  });
}

export const readFileTool: AgentTool = {
  definition: {
    name: "read_file",
    description:
      "Read a file from the company workspace by its path (for example \"marketing/launch-copy.md\" or \"Business Plan.md\"). " +
      "Use list_files to see what exists.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string", description: "Workspace path of the file" } },
      required: ["path"]
    }
  },
  async execute(input, ctx) {
    const path = typeof input.path === "string" ? input.path : "";
    const file = await findWorkspaceFile(ctx.orgId, path);
    if (!file) return `Error: no file at "${path}". Use list_files to see the workspace.`;
    const text = fileText(file);
    if (text == null) return `"${file.path ?? file.name}" is a binary file (${file.mimeType ?? "unknown type"}, ${file.sizeBytes} bytes); its content cannot be read as text.`;
    return text.length > READ_LIMIT ? `${text.slice(0, READ_LIMIT)}\n[truncated: ${text.length - READ_LIMIT} more characters]` : text;
  }
};

export const writeFileTool: AgentTool = {
  definition: {
    name: "write_file",
    description:
      "Create or update a text file in the company workspace (markdown, code, JSON, CSV...). Each write is a new version. " +
      "Use clear paths grouped by department, e.g. \"marketing/launch-post.md\" or \"engineering/landing/index.html\". " +
      `Files are deliverables a person reviews. Limit ${MAX_WORKSPACE_FILE_BYTES} bytes per file.`,
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Workspace path, e.g. \"sales/outreach-sequence.md\"" },
        content: { type: "string", description: "The full file content" },
        summary: { type: "string", description: "One sentence on what this file is, shown to the reviewer (optional)" }
      },
      required: ["path", "content"]
    }
  },
  async execute(input, ctx) {
    const path = typeof input.path === "string" ? input.path : "";
    const content = typeof input.content === "string" ? input.content : "";
    const summary = typeof input.summary === "string" ? input.summary : null;
    const [run, agent] = await Promise.all([
      runFor(ctx),
      prisma.agent.findUnique({ where: { id: ctx.agentId }, select: { departmentId: true } })
    ]);
    let result;
    try {
      result = await writeWorkspaceFile({
        orgId: ctx.orgId,
        path,
        content,
        agentId: ctx.agentId,
        departmentId: agent?.departmentId ?? null,
        taskId: run?.taskId ?? null,
        runId: run?.id ?? null
      });
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
    const artifact = await registerArtifact({
      orgId: ctx.orgId,
      kind: "document",
      title: result.file.path ?? result.file.name,
      summary,
      ref: result.file.path,
      fileId: result.file.id,
      runId: run?.id ?? null,
      rootRunId: run?.rootRunId ?? null,
      taskId: run?.taskId ?? null,
      planId: run?.planId ?? null,
      agentId: ctx.agentId,
      departmentId: agent?.departmentId ?? null,
      // Work handed over by a teammate is reviewed through the teammate's own deliverable.
      reviewStatus: run?.kind === "delegation" || run?.kind === "consult" ? "not_required" : "pending_review",
      // One artifact per file per run tree; a later write in the same work updates it.
      dedupeKey:`file:${result.file.id}:${run?.rootRunId ?? ctx.sessionId}`
    });
    return `${result.created ? "Created" : "Updated"} "${result.file.path}" (version ${result.version}, ${result.file.sizeBytes} bytes). Artifact ${artifact.id}.`;
  }
};

export const listFilesTool: AgentTool = {
  definition: {
    name: "list_files",
    description: "List files in the company workspace, newest first, optionally only under a directory such as \"marketing\".",
    input_schema: {
      type: "object",
      properties: { dir: { type: "string", description: "Directory prefix (optional)" } }
    }
  },
  async execute(input, ctx) {
    const dir = typeof input.dir === "string" && input.dir.trim() ? input.dir : null;
    const files = await listWorkspaceFiles(ctx.orgId, dir);
    if (!files.length) return dir ? `No files under "${dir}".` : "The workspace has no files yet.";
    return files.map((file) => `${file.path} (${file.sizeBytes} bytes, updated ${file.updatedAt.toISOString().slice(0, 16)})`).join("\n");
  }
};

export const deleteFileTool: AgentTool = {
  definition: {
    name: "delete_file",
    description: "Archive a file in the company workspace (its versions are kept and a person can restore it). Requires approval.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string", description: "Workspace path of the file to archive" } },
      required: ["path"]
    }
  },
  async execute(input, ctx) {
    const path = typeof input.path === "string" ? input.path : "";
    const file = await archiveWorkspaceFile(ctx.orgId, path);
    return file ? `Archived "${file.path ?? file.name}".` : `Error: no file at "${path}".`;
  }
};
