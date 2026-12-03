import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { AppError } from "@/lib/utils/error";

/**
 * The company's workspace files as agents see them: a flat namespace of paths ("marketing/launch-copy.md") stored in
 * Postgres, versioned, and visible to people in the file library. Text only (≤ 1 MB per file); binary uploads keep
 * metadata only until blob storage exists (see docs/STATUS.md).
 *
 * No permission checks here: callers are the agent tools (already inside a run of this org) and server code.
 */

export const MAX_WORKSPACE_FILE_BYTES = 1_000_000;
const MAX_PATH_LENGTH = 240;

/** Normalise an agent-supplied path: forward slashes, no leading slash, no `.`/`..` segments, no control characters. */
export function normalizeWorkspacePath(raw: string): string | null {
  const trimmed = raw.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!trimmed || trimmed.length > MAX_PATH_LENGTH || /[\u0000-\u001f]/.test(trimmed)) return null;
  const segments = trimmed.split("/").filter((segment) => segment.length > 0);
  if (segments.length === 0 || segments.some((segment) => segment === "." || segment === "..")) return null;
  return segments.join("/");
}

export function mimeTypeForPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    md: "text/markdown",
    markdown: "text/markdown",
    txt: "text/plain",
    json: "application/json",
    csv: "text/csv",
    html: "text/html",
    css: "text/css",
    js: "text/javascript",
    ts: "text/typescript",
    tsx: "text/typescript",
    jsx: "text/javascript",
    yml: "application/yaml",
    yaml: "application/yaml",
    sql: "application/sql",
    svg: "image/svg+xml",
    xml: "application/xml"
  };
  return map[ext] ?? "text/plain";
}

function baseName(path: string) {
  return path.split("/").pop() ?? path;
}

type FileRow = NonNullable<Awaited<ReturnType<typeof prisma.file.findFirst>>>;

/** The live (unarchived) file at a path, falling back to a file with that exact name (e.g. "Business Plan.md"). */
export async function findWorkspaceFile(orgId: string, rawPath: string): Promise<FileRow | null> {
  const path = normalizeWorkspacePath(rawPath);
  if (!path) return null;
  return (
    (await prisma.file.findFirst({ where: { organizationId: orgId, path, archivedAt: null }, orderBy: { updatedAt: "desc" } })) ??
    (path.includes("/")
      ? null
      : await prisma.file.findFirst({ where: { organizationId: orgId, name: path, archivedAt: null }, orderBy: { updatedAt: "desc" } }))
  );
}

/** The text of a file: its stored body, or for older uploads the preview kept in metadata. */
export function fileText(file: Pick<FileRow, "contentText" | "metadataJson">): string | null {
  if (file.contentText != null) return file.contentText;
  try {
    const meta = JSON.parse(file.metadataJson ?? "{}") as { previewText?: unknown };
    return typeof meta.previewText === "string" ? meta.previewText : null;
  } catch {
    return null;
  }
}

export type WriteResult = { file: FileRow; version: number; created: boolean };

/**
 * Create or update the file at `path` with a new version. Records who wrote it (agent, run, task, department).
 */
export async function writeWorkspaceFile(params: {
  orgId: string;
  path: string;
  content: string;
  agentId?: string | null;
  departmentId?: string | null;
  taskId?: string | null;
  runId?: string | null;
  userId?: string | null;
}): Promise<WriteResult> {
  const path = normalizeWorkspacePath(params.path);
  if (!path) throw new AppError("Invalid path: use a relative path like \"marketing/launch-copy.md\" without \"..\".", 422, "VALIDATION_ERROR");
  const sizeBytes = Buffer.byteLength(params.content, "utf8");
  if (sizeBytes > MAX_WORKSPACE_FILE_BYTES) {
    throw new AppError(`File too large (${sizeBytes} bytes). The limit is ${MAX_WORKSPACE_FILE_BYTES} bytes; split it into several files.`, 422, "VALIDATION_ERROR");
  }
  const checksum = createHash("sha256").update(params.content).digest("hex");
  const metadata = JSON.stringify({
    source: params.agentId ? "agent" : "user",
    agentId: params.agentId ?? null,
    runId: params.runId ?? null
  });

  return prisma.$transaction(async (tx) => {
    const existing = await tx.file.findFirst({ where: { organizationId: params.orgId, path, archivedAt: null }, orderBy: { updatedAt: "desc" } });
    if (existing) {
      const last = await tx.fileVersion.findFirst({ where: { fileId: existing.id }, orderBy: { versionNumber: "desc" } });
      const versionNumber = (last?.versionNumber ?? 0) + 1;
      const version = await tx.fileVersion.create({
        data: {
          fileId: existing.id,
          versionNumber,
          storageKey: `db:${params.orgId}:${existing.id}:v${versionNumber}`,
          sizeBytes,
          checksum,
          contentText: params.content,
          createdByUserId: params.userId ?? null
        }
      });
      const file = await tx.file.update({
        where: { id: existing.id },
        data: {
          contentText: params.content,
          sizeBytes,
          mimeType: mimeTypeForPath(path),
          currentVersionId: version.id,
          storageKey: version.storageKey,
          taskId: existing.taskId ?? params.taskId ?? null,
          departmentId: existing.departmentId ?? params.departmentId ?? null,
          metadataJson: metadata
        }
      });
      return { file, version: versionNumber, created: false };
    }

    const created = await tx.file.create({
      data: {
        organizationId: params.orgId,
        name: baseName(path),
        path,
        mimeType: mimeTypeForPath(path),
        sizeBytes,
        storageKey: "pending",
        visibility: "org",
        contentText: params.content,
        departmentId: params.departmentId ?? null,
        taskId: params.taskId ?? null,
        uploadedByUserId: params.userId ?? null,
        metadataJson: metadata
      }
    });
    const version = await tx.fileVersion.create({
      data: {
        fileId: created.id,
        versionNumber: 1,
        storageKey: `db:${params.orgId}:${created.id}:v1`,
        sizeBytes,
        checksum,
        contentText: params.content,
        createdByUserId: params.userId ?? null
      }
    });
    const file = await tx.file.update({ where: { id: created.id }, data: { currentVersionId: version.id, storageKey: version.storageKey } });
    return { file, version: 1, created: true };
  });
}

/** Paths of live workspace files, optionally under a directory prefix. */
export async function listWorkspaceFiles(orgId: string, dir?: string | null, limit = 200) {
  const prefix = dir ? normalizeWorkspacePath(dir) : null;
  const files = await prisma.file.findMany({
    where: {
      organizationId: orgId,
      archivedAt: null,
      ...(prefix ? { path: { startsWith: `${prefix}/` } } : {})
    },
    select: { id: true, path: true, name: true, sizeBytes: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: limit
  });
  return files.map((file) => ({ ...file, path: file.path ?? file.name }));
}

/** Archive (soft-delete) the file at a path. Versions are kept. */
export async function archiveWorkspaceFile(orgId: string, rawPath: string): Promise<FileRow | null> {
  const file = await findWorkspaceFile(orgId, rawPath);
  if (!file) return null;
  return prisma.file.update({ where: { id: file.id }, data: { archivedAt: new Date() } });
}
