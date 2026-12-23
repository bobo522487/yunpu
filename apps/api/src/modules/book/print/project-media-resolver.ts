/**
 * Resolves project-scoped image references (`projects/{projectId}/...` and
 * `article-assets/{projectId}/...`) from object storage for print/digital PDF
 * display-list replay, enforcing strict path-traversal and tenant isolation.
 */
export function createProjectMediaImageResolver(
  projectId: string,
  storage: {
    getObject: (key: string) => Promise<Uint8Array | null | undefined>;
  },
): (url: string) => Promise<Buffer | null> {
  const projectPrefix = `projects/${projectId}/`;
  const articleAssetsPrefix = `article-assets/${projectId}/`;
  const allowedPrefixes = [projectPrefix, articleAssetsPrefix] as const;
  const projectMediaRoutePrefix = `/api/v1/projects/${projectId}/media/`;
  const articleAssetsRoutePrefix = `/api/v1/projects/${projectId}/article-assets/`;
  return async (url: string): Promise<Buffer | null> => {
    let trimmed = url.trim().split(/[?#]/, 1)[0] ?? "";
    if (!trimmed) return null;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      try {
        trimmed = new URL(trimmed).pathname;
      } catch {
        return null;
      }
    }
    let key = "";
    if (trimmed.startsWith("/api/media/")) {
      try {
        key = decodeURIComponent(trimmed.slice("/api/media/".length));
      } catch {
        return null;
      }
    } else if (trimmed.startsWith(projectMediaRoutePrefix)) {
      try {
        const fileName = decodeURIComponent(
          trimmed.slice(projectMediaRoutePrefix.length),
        );
        key = `${projectPrefix}${fileName}`;
      } catch {
        return null;
      }
    } else if (trimmed.startsWith(articleAssetsRoutePrefix)) {
      try {
        const fileName = decodeURIComponent(
          trimmed.slice(articleAssetsRoutePrefix.length),
        );
        key = `${articleAssetsPrefix}${fileName}`;
      } catch {
        return null;
      }
    } else if (allowedPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
      key = trimmed;
    } else {
      return null;
    }
    if (
      !allowedPrefixes.some((prefix) => key.startsWith(prefix)) ||
      key.includes("\\") ||
      key.includes("\0") ||
      key.includes("%")
    ) {
      return null;
    }
    const segments = key.split("/");
    if (
      segments.some((seg) => seg === ".." || seg === "." || seg.length === 0)
    ) {
      return null;
    }
    const bytes = await storage.getObject(key);
    return bytes ? Buffer.from(bytes) : null;
  };
}
