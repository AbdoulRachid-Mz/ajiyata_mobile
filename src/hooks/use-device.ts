import { useEffect, useState } from "react";
import * as Device from "expo-device";
import { Storage } from "@/lib/storage";

export function useDevice() {
  const [deviceId, setDeviceId] = useState("unknown-device");

  useEffect(() => {
    void Storage.getCurrentDeviceId().then(setDeviceId);
  }, []);

  return {
    deviceId,
    deviceName: Device.deviceName,
    brand: Device.brand,
    modelName: Device.modelName,
    osName: Device.osName,
    osVersion: Device.osVersion,
    deviceType: Device.deviceType,
  };
}
