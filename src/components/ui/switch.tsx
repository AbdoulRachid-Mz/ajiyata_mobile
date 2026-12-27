// @/components/ui/switch.tsx
import { Switch as RNSwitch, SwitchProps, Platform, type SwitchInstance } from "react-native";
import { useTheme } from "@/contexts/theme-context";
import { forwardRef } from "react";

interface ThemedSwitchProps extends SwitchProps {
  className?: string;
}

const ThemedSwitch = forwardRef<SwitchInstance, ThemedSwitchProps>(({ ...props }, ref) => {
  const { theme, isDark } = useTheme();
  // Visible off-state track in both themes (the old border color was nearly
  // invisible on white cards in light mode).
  const offTrack = isDark ? "#475569" : "#94A3B8";

  return (
    <RNSwitch
      ref={ref}
      {...props}
      accessibilityRole="switch"
      accessibilityState={{
        checked: !!props.value,
        disabled: !!props.disabled,
        ...(props.accessibilityState ?? {}),
      }}
      trackColor={{ false: offTrack, true: theme.colors.primary, ...(props.trackColor ?? {}) }}
      thumbColor={Platform.OS === "ios" ? undefined : "#FFFFFF"}
      {...(Platform.OS === "web" ? { activeThumbColor: "#FFFFFF" } : null)}
      ios_backgroundColor={offTrack}
    />
  );
});

ThemedSwitch.displayName = "Switch";

export default ThemedSwitch;
