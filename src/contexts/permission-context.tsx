import Constants, { ExecutionEnvironment } from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import { createContext, ReactNode, useContext, useState } from "react";

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Dynamic import to avoid native-module crashes in Expo Go.
let Notifications: any;
if (!isExpoGo) {
  try {
    Notifications = require("expo-notifications");
  } catch {
    Notifications = null;
  }
}

interface PermissionContextType {
  notifications: {
    status: any;
    request: () => Promise<any>;
  };
  camera: {
    status: ImagePicker.PermissionStatus | null;
    request: () => Promise<ImagePicker.PermissionStatus>;
  };
}

const PermissionContext = createContext<PermissionContextType | undefined>(undefined);

export const usePermissions = () => {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error("usePermissions must be used within a PermissionProvider");
  }
  return context;
};

export const PermissionProvider = ({ children }: { children: ReactNode }) => {
  const [notificationStatus, setNotificationStatus] = useState<any>(null);
  const [cameraStatus, setCameraStatus] = useState<ImagePicker.PermissionStatus | null>(null);

  const requestNotificationPermission = async () => {
    if (isExpoGo || !Notifications) return "undetermined";
    const { status } = await Notifications.requestPermissionsAsync();
    setNotificationStatus(status);
    return status;
  };

  const requestCameraPermission = async () => {
    if (isExpoGo) return "undetermined" as ImagePicker.PermissionStatus;
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    setCameraStatus(status);
    return status;
  };

  return (
    <PermissionContext.Provider
      value={{
        notifications: {
          status: notificationStatus,
          request: requestNotificationPermission,
        },
        camera: {
          status: cameraStatus,
          request: requestCameraPermission,
        },
      }}
    >
      {children}
    </PermissionContext.Provider>
  );
};
