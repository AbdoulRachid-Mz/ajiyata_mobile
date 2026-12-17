import { useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";

export function useNetworkStatus() {
  const [isConnected, setIsConnected] = useState(true);
  const [isInternetReachable, setIsInternetReachable] = useState<boolean | null>(true);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setIsConnected(state.isConnected ?? false);
      setIsInternetReachable(state.isInternetReachable ?? null);
    });

    NetInfo.fetch()
      .then((state) => {
        setIsConnected(state.isConnected ?? false);
        setIsInternetReachable(state.isInternetReachable ?? null);
      })
      .catch(() => {
        // keep optimistic defaults
      });

    return () => {
      unsubscribe();
    };
  }, []);

  return { isConnected, isInternetReachable };
}
