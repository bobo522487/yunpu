const defaultConfig = require("../config");
const {
  createMiniProgramApiError,
  ensureMiniProgramSession,
  getStoredSession,
} = require("./session");

const PDF_CACHE_DIR_NAME = "book-pdfs";
const PDF_NOT_READY_MESSAGE =
  "该版本尚未生成移动端 PDF，请在 Web 端点击「补传 PDF」或重新发布";

/**
 * 与 GLOSSARY.md 角色口径一致：owner/editor 可通过右上角菜单转发/保存，viewer 仅在线只读。
 * @param {string | null | undefined} myRole
 * @returns {boolean}
 */
function shouldAllowPdfMenu(myRole) {
  return myRole === "owner" || myRole === "editor";
}

/**
 * @param {string} apiBaseUrl
 * @param {string} projectId
 * @param {string} bookId
 * @param {string} editionId
 * @returns {string}
 */
function buildBookEditionPdfUrl(apiBaseUrl, projectId, bookId, editionId) {
  const base = String(apiBaseUrl || "").replace(/\/+$/, "");
  return `${base}/api/v1/projects/${encodeURIComponent(projectId)}/books/${encodeURIComponent(bookId)}/editions/${encodeURIComponent(editionId)}/pdf`;
}

/**
 * @param {string} userDataPath
 * @param {string} editionId
 * @returns {string}
 */
function getCachedPdfPath(userDataPath, editionId) {
  const base = String(userDataPath || "").replace(/\/+$/, "");
  const safeId = String(editionId || "").replace(/[^0-9a-zA-Z_-]/g, "");
  if (!base || !safeId) return "";
  return `${base}/${PDF_CACHE_DIR_NAME}/${safeId}.pdf`;
}

/**
 * @param {any} fs
 * @param {string} cacheDir
 */
function ensureCacheDir(fs, cacheDir) {
  if (!fs || !cacheDir) return;
  try {
    fs.accessSync(cacheDir);
  } catch (_) {
    try {
      fs.mkdirSync(cacheDir, true);
    } catch (_) {
      // 目录已存在或不可创建时交由后续回退逻辑处理
    }
  }
}

/**
 * 列出缓存目录中除当前目标外的旧 PDF，按最后修改时间升序排列（最旧优先）。
 * @param {any} fs
 * @param {string} cacheDir
 * @param {string} keepFileName
 * @returns {Array<{ name: string; fullPath: string; mtime: number }>}
 */
function listCachedPdfsOldestFirst(fs, cacheDir, keepFileName) {
  if (!fs || !cacheDir || typeof fs.readdirSync !== "function") return [];
  try {
    const files = fs.readdirSync(cacheDir) || [];
    /** @type {Array<{ name: string; fullPath: string; mtime: number }>} */
    const entries = [];
    for (let i = 0; i < files.length; i += 1) {
      const name = String(files[i] || "");
      if (!name.endsWith(".pdf") || name === keepFileName) continue;
      const fullPath = `${cacheDir}/${name}`;
      let mtime = 0;
      try {
        if (typeof fs.statSync === "function") {
          const st = fs.statSync(fullPath);
          mtime = Number((st && st.lastModifiedTime) || 0);
        }
      } catch (_) {
        mtime = 0;
      }
      entries.push({ name, fullPath, mtime });
    }
    entries.sort((a, b) => a.mtime - b.mtime);
    return entries;
  } catch (_) {
    return [];
  }
}

/**
 * 尝试将下载临时文件持久化至本地缓存；若空间受限则按最旧优先逐个清理旧缓存并重试，
 * 写入成功即停止清理；全部清理后仍失败则回退使用临时路径。
 * @param {any} fs
 * @param {string} tempFilePath
 * @param {string} cachePath
 * @param {string} cacheDir
 * @returns {string}
 */
function persistPdfToCache(fs, tempFilePath, cachePath, cacheDir) {
  if (!fs || !cachePath || !tempFilePath) return tempFilePath;
  ensureCacheDir(fs, cacheDir);
  const saveOnce = () => {
    if (typeof fs.saveFileSync === "function") {
      fs.saveFileSync(tempFilePath, cachePath);
      return true;
    }
    if (typeof fs.copyFileSync === "function") {
      fs.copyFileSync(tempFilePath, cachePath);
      return true;
    }
    return false;
  };
  try {
    return saveOnce() ? cachePath : tempFilePath;
  } catch (_) {
    const keepName = cachePath.split("/").pop() || "";
    const candidates = listCachedPdfsOldestFirst(fs, cacheDir, keepName);
    for (let i = 0; i < candidates.length; i += 1) {
      try {
        fs.unlinkSync(candidates[i].fullPath);
      } catch (_) {
        // 忽略单个文件清理失败
      }
      try {
        if (saveOnce()) return cachePath;
      } catch (_) {
        // 空间仍不足，继续清理下一份最旧缓存
      }
    }
    return tempFilePath;
  }
}

/**
 * @param {any} wxApi
 * @param {string} filePath
 * @param {boolean} showMenu
 * @returns {Promise<void>}
 */
function openPdfDocument(wxApi, filePath, showMenu) {
  return new Promise((resolve, reject) => {
    wxApi.openDocument({
      filePath,
      fileType: "pdf",
      showMenu: Boolean(showMenu),
      success: () => resolve(),
      fail: (err) => {
        reject(
          createMiniProgramApiError({
            code: "OPEN_DOCUMENT_FAILED",
            message:
              (err && (err.errMsg || err.message)) || "无法打开谱书 PDF 文件",
          }),
        );
      },
    });
  });
}

/**
 * 下载（或命中本地缓存）指定已发布谱书版本 PDF 并调用 wx.openDocument 原生打开。
 * @param {{
 *   projectId: string;
 *   bookId: string;
 *   editionId: string;
 *   myRole?: string;
 *   onProgress?: (progress: number) => void;
 *   deps?: {
 *     wxApi?: any;
 *     apiBaseUrl?: string;
 *     getToken?: () => Promise<string>;
 *   };
 * }} params
 * @returns {Promise<{ filePath: string; fromCache: boolean }>}
 */
async function openPublishedBookPdf(params) {
  const { projectId, bookId, editionId, myRole, onProgress, deps } =
    params || {};
  if (!projectId || !bookId || !editionId) {
    throw createMiniProgramApiError({
      code: "VALIDATION",
      message: "缺少谱书版本参数",
    });
  }

  const wxApi = (deps && deps.wxApi) || (typeof wx !== "undefined" ? wx : null);
  if (!wxApi || typeof wxApi.openDocument !== "function") {
    throw createMiniProgramApiError({
      code: "UNSUPPORTED",
      message: "当前环境不支持打开 PDF 文档",
    });
  }

  const showMenu = shouldAllowPdfMenu(myRole);
  const fs =
    typeof wxApi.getFileSystemManager === "function"
      ? wxApi.getFileSystemManager()
      : null;
  const userDataPath =
    (wxApi.env && typeof wxApi.env.USER_DATA_PATH === "string"
      ? wxApi.env.USER_DATA_PATH
      : "") || "";
  const cacheDir = userDataPath
    ? `${userDataPath.replace(/\/+$/, "")}/${PDF_CACHE_DIR_NAME}`
    : "";
  const cachePath = getCachedPdfPath(userDataPath, editionId);

  // 1. 优先命中本地缓存，二次点击秒开。
  if (fs && cachePath && typeof fs.accessSync === "function") {
    let cached = false;
    try {
      fs.accessSync(cachePath);
      cached = true;
    } catch (_) {
      cached = false;
    }
    if (cached) {
      try {
        await openPdfDocument(wxApi, cachePath, showMenu);
        return { filePath: cachePath, fromCache: true };
      } catch (_) {
        // 缓存文件损坏时自动移除并回退重新下载
        try {
          if (typeof fs.unlinkSync === "function") fs.unlinkSync(cachePath);
        } catch (_) {
          // 忽略删除异常
        }
      }
    }
  }

  // 2. 获取有效 Bearer Token。
  let token = "";
  if (deps && typeof deps.getToken === "function") {
    token = String((await deps.getToken()) || "").trim();
  } else {
    const stored = getStoredSession();
    if (stored && stored.token) {
      token = stored.token;
    } else {
      const ensured = await ensureMiniProgramSession();
      token = (ensured && ensured.token) || "";
    }
  }
  if (!token) {
    throw createMiniProgramApiError({
      code: "UNAUTHORIZED",
      statusCode: 401,
      message: "请先登录后再预览谱书",
    });
  }

  const apiBaseUrl =
    (deps && deps.apiBaseUrl) || defaultConfig.API_BASE_URL || "";
  const url = buildBookEditionPdfUrl(apiBaseUrl, projectId, bookId, editionId);

  // 3. 鉴权下载 PDF 并汇报进度。
  const downloadRes = await new Promise((resolve, reject) => {
    const task = wxApi.downloadFile({
      url,
      header: {
        Authorization: `Bearer ${token}`,
      },
      success: (res) => resolve(res),
      fail: (err) => {
        reject(
          createMiniProgramApiError({
            code: "NETWORK_ERROR",
            message:
              (err && (err.errMsg || err.message)) || "下载谱书 PDF 失败",
          }),
        );
      },
    });
    if (
      task &&
      typeof task.onProgressUpdate === "function" &&
      typeof onProgress === "function"
    ) {
      task.onProgressUpdate((ev) => {
        const pct = Number(ev && ev.progress);
        if (Number.isFinite(pct)) {
          onProgress(Math.max(0, Math.min(100, Math.round(pct))));
        }
      });
    }
  });

  const statusCode = Number(downloadRes && downloadRes.statusCode) || 0;
  if (statusCode === 401) {
    throw createMiniProgramApiError({
      code: "UNAUTHORIZED",
      statusCode: 401,
      message: "登录状态已过期，请重新登录",
    });
  }
  if (statusCode === 404) {
    throw createMiniProgramApiError({
      code: "PDF_NOT_READY",
      statusCode: 404,
      message: PDF_NOT_READY_MESSAGE,
    });
  }
  if (statusCode < 200 || statusCode >= 300 || !downloadRes.tempFilePath) {
    throw createMiniProgramApiError({
      code: `HTTP_${statusCode || 500}`,
      statusCode,
      message: "下载谱书 PDF 失败，请稍后重试",
    });
  }

  const finalPath = persistPdfToCache(
    fs,
    downloadRes.tempFilePath,
    cachePath,
    cacheDir,
  );
  await openPdfDocument(wxApi, finalPath, showMenu);
  return { filePath: finalPath, fromCache: false };
}

module.exports = {
  PDF_CACHE_DIR_NAME,
  PDF_NOT_READY_MESSAGE,
  shouldAllowPdfMenu,
  buildBookEditionPdfUrl,
  getCachedPdfPath,
  openPublishedBookPdf,
};
