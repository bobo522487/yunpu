/**
 * 云谱小程序契约派生具名操作模块（ADR-0120 / ADR-0169）。
 * 由 `scripts/miniprogram-routes.manifest.json` + `contracts/openapi.json` 自动生成，禁止手改。
 * 更新请运行 `pnpm clients:gen`；CI 与单测用 `pnpm clients:check` 校验零漂移。
 */

function buildPath(template, params) {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, function (_, key) {
    const value = params && params[key];
    if (value === undefined || value === null || value === "") {
      throw new Error("缺少路径参数：" + key + "（" + template + "）");
    }
    return encodeURIComponent(String(value));
  });
}

function cleanQuery(query) {
  if (!query || typeof query !== "object") return undefined;
  const out = {};
  let hasAny = false;
  const keys = Object.keys(query);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const value = query[key];
    if (value !== undefined && value !== null && value !== "") {
      out[key] = value;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

const urls = Object.freeze({
  bookEditionPdf: function bookEditionPdf(apiBaseUrl, params) {
    const base = String(apiBaseUrl || "").replace(/\/+$/, "");
    return base + buildPath("/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}/pdf", params);
  },
  projectMediaBase: function projectMediaBase(apiBaseUrl, params) {
    const base = String(apiBaseUrl || "").replace(/\/+$/, "");
    return base + buildPath("/api/v1/projects/{projectId}/media", params);
  },
});

function createMiniProgramApi(transport) {
  const isFresh = {
    getAuthSession: function getAuthSession() {
      return typeof transport.isFresh === "function" ? transport.isFresh("/api/v1/auth/session") : false;
    },
    listProjects: function listProjects() {
      return typeof transport.isFresh === "function" ? transport.isFresh("/api/v1/projects") : false;
    },
    getProject: function getProject(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}", params)) : false;
    },
    getProjectStats: function getProjectStats(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/stats", params)) : false;
    },
    getProjectLayoutConfig: function getProjectLayoutConfig(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/layout-config", params)) : false;
    },
    listProjectMembers: function listProjectMembers(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/members", params)) : false;
    },
    listPersonBindingRequests: function listPersonBindingRequests(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/person-binding-requests", params)) : false;
    },
    listLineages: function listLineages(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/lineages", params)) : false;
    },
    getLineageGraph: function getLineageGraph(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/lineages/{lineageId}/graph", params), cleanQuery(query)) : false;
    },
    getSubgraph: function getSubgraph(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/subgraph", params), cleanQuery(query)) : false;
    },
    listPersons: function listPersons(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/persons", params), cleanQuery(query)) : false;
    },
    getPerson: function getPerson(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/persons/{personId}", params)) : false;
    },
    listPersonMedia: function listPersonMedia(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/persons/{personId}/media", params)) : false;
    },
    getPersonBinding: function getPersonBinding(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/person-binding", params)) : false;
    },
    listBooks: function listBooks(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/books", params), cleanQuery(query)) : false;
    },
    getBook: function getBook(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/books/{bookId}", params)) : false;
    },
    listBookEditions: function listBookEditions(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/books/{bookId}/editions", params), cleanQuery(query)) : false;
    },
    getBookEdition: function getBookEdition(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}", params)) : false;
    },
    listInvites: function listInvites(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/invites", params), cleanQuery(query)) : false;
    },
    listJoinRequests: function listJoinRequests(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/join-requests", params)) : false;
    },
    getDelegatedApprovals: function getDelegatedApprovals(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/delegated-approvals", params)) : false;
    },
    listReminders: function listReminders(params, query) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/reminders", params), cleanQuery(query)) : false;
    },
    listPersonSubscriptions: function listPersonSubscriptions(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/person-subscriptions", params)) : false;
    },
    listAnnouncements: function listAnnouncements(params) {
      return typeof transport.isFresh === "function" ? transport.isFresh(buildPath("/api/v1/projects/{projectId}/announcements", params)) : false;
    },
    previewInvite: function previewInvite(query) {
      return typeof transport.isFresh === "function" ? transport.isFresh("/api/v1/invites/preview", cleanQuery(query)) : false;
    },
    getAccount: function getAccount() {
      return typeof transport.isFresh === "function" ? transport.isFresh("/api/v1/account") : false;
    },
  };

  return {
    getAuthSession: function getAuthSession(opts) {
      return transport.get("/api/v1/auth/session", undefined, opts);
    },
    signOut: function signOut() {
      return transport.mutate("POST", "/api/v1/auth/sign-out");
    },
    listProjects: function listProjects(opts) {
      return transport.get("/api/v1/projects", undefined, opts);
    },
    getProject: function getProject(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}", params), undefined, opts);
    },
    updateProject: function updateProject(params, body) {
      return transport.mutate("PATCH", buildPath("/api/v1/projects/{projectId}", params), body);
    },
    deleteProject: function deleteProject(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}", params));
    },
    getProjectStats: function getProjectStats(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/stats", params), undefined, opts);
    },
    getProjectLayoutConfig: function getProjectLayoutConfig(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/layout-config", params), undefined, opts);
    },
    updateProjectLayoutConfig: function updateProjectLayoutConfig(params, body) {
      return transport.mutate("PUT", buildPath("/api/v1/projects/{projectId}/layout-config", params), body);
    },
    listProjectMembers: function listProjectMembers(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/members", params), undefined, opts);
    },
    updateProjectMember: function updateProjectMember(params, body) {
      return transport.mutate("PATCH", buildPath("/api/v1/projects/{projectId}/members/{userId}", params), body);
    },
    removeProjectMember: function removeProjectMember(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}/members/{userId}", params));
    },
    bindMemberPerson: function bindMemberPerson(params, body) {
      return transport.mutate("PUT", buildPath("/api/v1/projects/{projectId}/members/{userId}/person-binding", params), body);
    },
    unbindMemberPerson: function unbindMemberPerson(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}/members/{userId}/person-binding", params));
    },
    selfBindPerson: function selfBindPerson(params, body) {
      return transport.mutate("PUT", buildPath("/api/v1/projects/{projectId}/person-binding/self", params), body);
    },
    listPersonBindingRequests: function listPersonBindingRequests(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/person-binding-requests", params), undefined, opts);
    },
    createPersonBindingRequest: function createPersonBindingRequest(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/person-binding-requests", params), body);
    },
    withdrawPersonBindingRequest: function withdrawPersonBindingRequest(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}/person-binding-requests/{requestId}", params));
    },
    approvePersonBindingRequest: function approvePersonBindingRequest(params) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/person-binding-requests/{requestId}/approve", params));
    },
    rejectPersonBindingRequest: function rejectPersonBindingRequest(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/person-binding-requests/{requestId}/reject", params), body);
    },
    listLineages: function listLineages(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/lineages", params), undefined, opts);
    },
    getLineageGraph: function getLineageGraph(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/lineages/{lineageId}/graph", params), cleanQuery(query), opts);
    },
    getSubgraph: function getSubgraph(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/subgraph", params), cleanQuery(query), opts);
    },
    listPersons: function listPersons(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/persons", params), cleanQuery(query), opts);
    },
    createPerson: function createPerson(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/persons", params), body);
    },
    getPerson: function getPerson(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/persons/{personId}", params), undefined, opts);
    },
    updatePersonAggregate: function updatePersonAggregate(params, body) {
      return transport.mutate("PUT", buildPath("/api/v1/projects/{projectId}/persons/{personId}/aggregate", params), body);
    },
    listPersonMedia: function listPersonMedia(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/persons/{personId}/media", params), undefined, opts);
    },
    getPersonBinding: function getPersonBinding(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/person-binding", params), undefined, opts);
    },
    createRelative: function createRelative(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/relatives", params), body);
    },
    listBooks: function listBooks(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/books", params), cleanQuery(query), opts);
    },
    getBook: function getBook(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/books/{bookId}", params), undefined, opts);
    },
    listBookEditions: function listBookEditions(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/books/{bookId}/editions", params), cleanQuery(query), opts);
    },
    getBookEdition: function getBookEdition(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}", params), undefined, opts);
    },
    listInvites: function listInvites(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/invites", params), cleanQuery(query), opts);
    },
    createInvite: function createInvite(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/invites", params), body);
    },
    revokeInvite: function revokeInvite(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}/invites/{inviteId}", params));
    },
    listJoinRequests: function listJoinRequests(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/join-requests", params), undefined, opts);
    },
    approveJoinRequest: function approveJoinRequest(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/join-requests/{requestId}/approve", params), body);
    },
    rejectJoinRequest: function rejectJoinRequest(params) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/join-requests/{requestId}/reject", params));
    },
    getDelegatedApprovals: function getDelegatedApprovals(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/delegated-approvals", params), undefined, opts);
    },
    approveDelegatedRequest: function approveDelegatedRequest(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/delegated-approvals/{requestId}/approve", params), body);
    },
    rejectDelegatedRequest: function rejectDelegatedRequest(params) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/delegated-approvals/{requestId}/reject", params));
    },
    listReminders: function listReminders(params, query, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/reminders", params), cleanQuery(query), opts);
    },
    updateReminderSubscriptions: function updateReminderSubscriptions(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/reminder-subscriptions", params), body);
    },
    listPersonSubscriptions: function listPersonSubscriptions(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/person-subscriptions", params), undefined, opts);
    },
    subscribePerson: function subscribePerson(params) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/person-subscriptions/{personId}", params));
    },
    unsubscribePerson: function unsubscribePerson(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}/person-subscriptions/{personId}", params));
    },
    listAnnouncements: function listAnnouncements(params, opts) {
      return transport.get(buildPath("/api/v1/projects/{projectId}/announcements", params), undefined, opts);
    },
    createAnnouncement: function createAnnouncement(params, body) {
      return transport.mutate("POST", buildPath("/api/v1/projects/{projectId}/announcements", params), body);
    },
    updateAnnouncement: function updateAnnouncement(params, body) {
      return transport.mutate("PATCH", buildPath("/api/v1/projects/{projectId}/announcements/{announcementId}", params), body);
    },
    deleteAnnouncement: function deleteAnnouncement(params) {
      return transport.mutate("DELETE", buildPath("/api/v1/projects/{projectId}/announcements/{announcementId}", params));
    },
    previewInvite: function previewInvite(query, opts) {
      return transport.optionalGet("/api/v1/invites/preview", cleanQuery(query), opts);
    },
    submitInviteProfile: function submitInviteProfile(body) {
      return transport.mutate("POST", "/api/v1/invites/submit-profile", body);
    },
    sendInviteSelfVerifySms: function sendInviteSelfVerifySms(body) {
      return transport.mutate("POST", "/api/v1/invites/self-verify/sms/send", body);
    },
    verifyInviteSelfVerifySms: function verifyInviteSelfVerifySms(body) {
      return transport.mutate("POST", "/api/v1/invites/self-verify/sms/verify", body);
    },
    getAccount: function getAccount(opts) {
      return transport.get("/api/v1/account", undefined, opts);
    },
    updateAccount: function updateAccount(body) {
      return transport.mutate("PATCH", "/api/v1/account", body);
    },
    updateAccountPrivacy: function updateAccountPrivacy(body) {
      return transport.mutate("PATCH", "/api/v1/account/privacy", body);
    },
    isFresh: isFresh,
    urls: urls,
  };
}

module.exports = {
  buildPath,
  cleanQuery,
  urls,
  createMiniProgramApi,
};
