export type SessionUser = {
  id: string;
  email: string;
  name: string;
  phoneNumber?: string | null;
};

export type ApiEnv = {
  Variables: {
    user: SessionUser | null;
    requestId: string;
  };
};
