import { useEffect } from "react";
import { router, usePathname } from "expo-router";
import { useSession } from "./session";

/** Account screens: a guest is sent to sign in, then comes back here. */
export function useRequireUser() {
  const status = useSession((s) => s.status);
  const me = useSession((s) => s.me);
  const path = usePathname();
  useEffect(() => {
    if (status === "guest") router.replace({ pathname: "/account/login", params: { next: path } });
  }, [status, path]);
  return me;
}
