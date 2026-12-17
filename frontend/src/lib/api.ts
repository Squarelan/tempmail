import type {
  Account,
  CatchallMailboxSummary,
  CreateMailboxPayload,
  CreateMailboxResponse,
  Domain,
  EmailDetail,
  EmailSummary,
  Mailbox,
  MeAccount,
  PagedResponse,
  PublicSettings,
  Stats,
  SubmitDomainResponse,
} from '../types/api';

const API_KEY_STORAGE = 'tm_apikey';

export class ApiError extends Error {
  status: number;
  code?: string;
  payload?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, payload?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export function getStoredApiKey(): string {
  return localStorage.getItem(API_KEY_STORAGE) || '';
}

export function setStoredApiKey(key: string): void {
  if (key) {
    localStorage.setItem(API_KEY_STORAGE, key);
  } else {
    localStorage.removeItem(API_KEY_STORAGE);
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; overrideKey?: string } = {},
): Promise<T> {
  const { auth = true, overrideKey, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  if (!headers.has('Content-Type') && rest.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (auth) {
    const key = overrideKey ?? getStoredApiKey();
    if (key) {
      headers.set('Authorization', `Bearer ${key}`);
    }
  }

  const resp = await fetch(path, { ...rest, headers });
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!resp.ok) {
    const errMsg = typeof data.error === 'string' ? data.error : `请求失败 (${resp.status})`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    throw new ApiError(errMsg, resp.status, code, data);
  }

  return data as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') {
      qs.set(k, String(v));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const api = {
  publicSettings: () => request<PublicSettings>('/public/settings', { auth: false }),
  publicStats: () => request<Stats>('/public/stats', { auth: false }),
  register: (username: string, email = '') =>
    request<{ id: string; username: string; api_key: string; permanent_mailbox_quota: number; message: string }>(
      '/public/register',
      { method: 'POST', auth: false, body: JSON.stringify({ username, email }) },
    ),
  exchangeOAuthCode: (code: string) =>
    request<{ api_key: string; username: string; provider: string }>('/public/oauth/exchange', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ code }),
    }),

  me: (overrideKey?: string) => request<MeAccount>('/api/me', { overrideKey }),
  createLiveTicket: () => request<{ ticket: string; expires_in: number }>('/api/live/ticket', { method: 'POST' }),
  stats: () => request<Stats>('/api/stats'),

  domains: async (): Promise<Domain[]> => {
    const res = await request<{ domains: Domain[] }>('/api/domains');
    return res.domains || [];
  },
  domainStatus: (id: number) => request<Domain>(`/api/domains/${id}/status`),
  submitDomain: (domain: string) =>
    request<SubmitDomainResponse>('/api/domains/submit', {
      method: 'POST',
      body: JSON.stringify({ domain }),
    }),

  listMailboxes: (params: { page?: number; size?: number; q?: string; kind?: string } = {}) =>
    request<PagedResponse<Mailbox>>(`/api/mailboxes${buildQuery(params)}`),
  createMailbox: (payload: CreateMailboxPayload = {}) =>
    request<CreateMailboxResponse>('/api/mailboxes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  renewMailbox: (id: string) =>
    request<{ mailbox: Mailbox; capped: boolean; message: string }>(`/api/mailboxes/${id}/renew`, {
      method: 'POST',
    }),
  deleteMailbox: (id: string) =>
    request<{ message: string }>(`/api/mailboxes/${id}`, { method: 'DELETE' }),

  listEmails: (mailboxId: string, params: { page?: number; size?: number; q?: string } = {}) =>
    request<PagedResponse<EmailSummary>>(`/api/mailboxes/${mailboxId}/emails${buildQuery(params)}`),
  getEmail: async (mailboxId: string, emailId: string): Promise<EmailDetail> => {
    const res = await request<{ email: EmailDetail }>(`/api/mailboxes/${mailboxId}/emails/${emailId}`);
    return res.email;
  },
  deleteEmail: (mailboxId: string, emailId: string) =>
    request<{ message: string }>(`/api/mailboxes/${mailboxId}/emails/${emailId}`, { method: 'DELETE' }),

  admin: {
    listAccounts: (params: { page?: number; size?: number; q?: string; role?: string } = {}) =>
      request<PagedResponse<Account>>(`/api/admin/accounts${buildQuery(params)}`),
    createAccount: (username: string, is_admin: boolean, email = '') =>
      request<Account>('/api/admin/accounts', {
        method: 'POST',
        body: JSON.stringify({ username, email, is_admin }),
      }),
    deleteAccount: (id: string) =>
      request<{ message: string }>(`/api/admin/accounts/${id}`, { method: 'DELETE' }),
    setAdmin: (id: string, is_admin: boolean) =>
      request<{ message: string; account: Account }>(`/api/admin/accounts/${id}/admin`, {
        method: 'PUT',
        body: JSON.stringify({ is_admin }),
      }),
    setQuota: (id: string, permanent_mailbox_quota: number) =>
      request<{ message: string; account: Account }>(`/api/admin/accounts/${id}/quota`, {
        method: 'PUT',
        body: JSON.stringify({ permanent_mailbox_quota }),
      }),

    listCatchallMailboxes: (params: { page?: number; size?: number; q?: string; owner?: string } = {}) =>
      request<PagedResponse<CatchallMailboxSummary>>(`/api/admin/catchall/mailboxes${buildQuery(params)}`),
    deleteCatchallMailbox: (id: string) =>
      request<{ message: string }>(`/api/admin/catchall/mailboxes/${id}`, { method: 'DELETE' }),
    listCatchallEmails: (mailboxId: string, params: { page?: number; size?: number; q?: string } = {}) =>
      request<PagedResponse<EmailSummary>>(`/api/admin/catchall/mailboxes/${mailboxId}/emails${buildQuery(params)}`),
    getCatchallEmail: async (mailboxId: string, emailId: string): Promise<EmailDetail> => {
      const res = await request<{ email: EmailDetail }>(
        `/api/admin/catchall/mailboxes/${mailboxId}/emails/${emailId}`,
      );
      return res.email;
    },
    deleteCatchallEmail: (mailboxId: string, emailId: string) =>
      request<{ message: string }>(`/api/admin/catchall/mailboxes/${mailboxId}/emails/${emailId}`, {
        method: 'DELETE',
      }),

    addDomain: (domain: string) =>
      request<SubmitDomainResponse>('/api/admin/domains', {
        method: 'POST',
        body: JSON.stringify({ domain }),
      }),
    mxImportDomain: (domain: string, force = false) =>
      request<SubmitDomainResponse>('/api/admin/domains/mx-import', {
        method: 'POST',
        body: JSON.stringify({ domain, force }),
      }),
    toggleDomain: (id: number, active: boolean) =>
      request<{ message: string }>(`/api/admin/domains/${id}/toggle`, {
        method: 'PUT',
        body: JSON.stringify({ active }),
      }),
    setDomainAdminOnly: (id: number, admin_only: boolean) =>
      request<{ message: string; admin_only: boolean }>(`/api/admin/domains/${id}/admin-only`, {
        method: 'PUT',
        body: JSON.stringify({ admin_only }),
      }),
    batchSetDomainsAdminOnly: (payload: { ids?: number[]; all?: boolean; admin_only: boolean }) =>
      request<{ message: string; affected: number; admin_only: boolean }>('/api/admin/domains/admin-only/batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    deleteDomain: (id: number, force = false) =>
      request<{ message: string }>(`/api/admin/domains/${id}${force ? '?force=true' : ''}`, {
        method: 'DELETE',
      }),

    getSettings: () => request<Record<string, string>>('/api/admin/settings'),
    saveSettings: (payload: Record<string, string>) =>
      request<{ message: string }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
  },
};
