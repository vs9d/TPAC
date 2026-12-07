import { QueryClient, onlineManager } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { ApiError } from "./api";

// TanStack Query follows the phone's connection
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)));

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 1000 * 60 * 60 * 24 * 3,
      retry: (n, e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)) && n < 2,
      networkMode: "offlineFirst",
    },
    mutations: { networkMode: "online" },
  },
});

/** Screens are kept on the phone, so the app opens with the last data when there is no internet. */
export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: "tpac-query-cache", throttleTime: 2000 });
