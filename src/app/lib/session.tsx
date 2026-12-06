import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ShopRecord } from "../../shared/types";
import { apiGet, apiPost, setCsrfToken } from "./api";

type MeResponse = { user: { email: string } | null; csrf?: string; shop?: ShopRecord | null; shops?: ShopRecord[] };

type SessionState = {
  loading: boolean;
  user: { email: string } | null;
  shop: ShopRecord | null;
  shops: ShopRecord[];
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [shops, setShops] = useState<ShopRecord[]>([]);

  const load = useCallback(async () => {
    try {
      const me = await apiGet<MeResponse>("/api/auth/me");
      if (me.user && me.csrf) setCsrfToken(me.csrf);
      setUser(me.user);
      setShops(me.shops ?? (me.shop ? [me.shop] : []));
    } catch {
      setUser(null);
      setShops([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const res = await apiPost<{ user: { email: string }; csrf: string; shop: ShopRecord | null; shops?: ShopRecord[] }>(
        "/api/auth/login",
        { email, password },
      );
      setCsrfToken(res.csrf);
      setUser(res.user);
      setShops(res.shops ?? (res.shop ? [res.shop] : []));
    },
    [],
  );

  const signUp = useCallback(
    async (email: string, password: string) => {
      const res = await apiPost<{ user: { email: string }; csrf: string; shop: ShopRecord | null; shops?: ShopRecord[] }>(
        "/api/auth/signup",
        { email, password },
      );
      setCsrfToken(res.csrf);
      setUser(res.user);
      setShops(res.shops ?? (res.shop ? [res.shop] : []));
    },
    [],
  );

  const signOut = useCallback(async () => {
    await apiPost("/api/auth/logout");
    setCsrfToken("");
    setUser(null);
    setShops([]);
  }, []);

  const value = useMemo(
    () => ({ loading, user, shop: shops[0] ?? null, shops, signIn, signUp, signOut, refresh: load }),
    [loading, user, shops, signIn, signUp, signOut, load],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
