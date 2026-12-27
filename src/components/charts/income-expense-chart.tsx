import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import ThemedText from "@/components/ui/text";
import { useTheme } from "@/contexts/theme-context";
import type { TimeBucket } from "@/features/stats/stats";
import { formatCompact, formatCurrency } from "@/lib/formatters/currency";
import { formatDate, formatPeriod } from "@/lib/formatters/date";
import { axisTicks, labelledIndexes } from "./scale";

// Told apart with the common forms of colour blindness, unlike the app's
// plain green and red, on the light and the dark card.
const SERIES = {
  light: { income: "#0CA678", expense: "#C92A2A" },
  dark: { income: "#10B395", expense: "#DC4C4C" },
} as const;

const PLOT_HEIGHT = 160;
const AXIS_WIDTH = 44;
const MAX_LABELS = 4;

type Bucket = TimeBucket;

function shortLabel(bucket: Bucket): string {
  if (bucket.unit === "year") return String(bucket.start.getFullYear());
  return formatDate(bucket.start, bucket.unit === "month" ? "month" : "dayMonth");
}

function fullLabel(bucket: Bucket): string {
  if (bucket.unit === "year") return String(bucket.start.getFullYear());
  if (bucket.unit === "month") return formatDate(bucket.start, "monthYear");
  return formatPeriod(bucket.start, bucket.end);
}

/** Income and expense per period. Pressing a period shows its amounts. */
export function IncomeExpenseChart({
  buckets,
  currency,
  show,
}: {
  buckets: Bucket[];
  currency: string;
  show: "all" | "income" | "expense";
}) {
  const { t } = useTranslation();
  const { theme, isDark } = useTheme();
  const colors = isDark ? SERIES.dark : SERIES.light;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const series = (["income", "expense"] as const).filter((s) => show === "all" || show === s);
  const max = Math.max(0, ...buckets.flatMap((b) => series.map((s) => b[s])));
  const ticks = axisTicks(max);
  const top = ticks[ticks.length - 1];
  const labels = labelledIndexes(buckets.length, MAX_LABELS);
  // By default, the latest period where something happened.
  const selected =
    buckets.find((b) => b.key === selectedKey) ??
    [...buckets].reverse().find((b) => b.count > 0) ??
    buckets[buckets.length - 1];

  if (!selected) return null;

  return (
    <View style={{ gap: theme.spacing.md }}>
      <View accessibilityLiveRegion="polite" style={{ gap: theme.spacing.xs }}>
        <ThemedText variant="sm" color="mutedForeground">
          {fullLabel(selected)}
        </ThemedText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: theme.spacing.lg }}>
          {series.map((s) => (
            <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colors[s] }}
              />
              <ThemedText variant="sm" color="mutedForeground">
                {t(`stats.${s}`)}
              </ThemedText>
              <ThemedText variant="sm" weight="semibold">
                {formatCurrency(selected[s], currency)}
              </ThemedText>
            </View>
          ))}
        </View>
      </View>

      <View style={{ height: PLOT_HEIGHT + 24 }}>
        {ticks.map((tick) => (
          <View
            key={tick}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 24 + (tick / top) * (PLOT_HEIGHT - 12) - 8,
              height: 16,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <ThemedText
              variant="xs"
              color="mutedForeground"
              numberOfLines={1}
              style={{ width: AXIS_WIDTH, paddingRight: 8, textAlign: "right" }}
            >
              {formatCompact(tick)}
            </ThemedText>
            <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.border }} />
          </View>
        ))}

        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: AXIS_WIDTH,
            right: 0,
            flexDirection: "row",
          }}
        >
          {buckets.map((bucket, index) => {
            const active = bucket.key === selected.key;
            return (
              <Pressable
                key={bucket.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={[
                  fullLabel(bucket),
                  ...series.map((s) => `${t(`stats.${s}`)} ${formatCurrency(bucket[s], currency)}`),
                ].join(", ")}
                onPress={() => setSelectedKey(bucket.key)}
                style={{ flex: 1 }}
              >
                <View
                  style={{
                    height: PLOT_HEIGHT,
                    flexDirection: "row",
                    alignItems: "flex-end",
                    justifyContent: "center",
                    gap: 2,
                    paddingHorizontal: 1,
                    borderTopLeftRadius: 6,
                    borderTopRightRadius: 6,
                    backgroundColor: active ? theme.colors.foreground + "0F" : "transparent",
                  }}
                >
                  {series.map((s) => (
                    <View
                      key={s}
                      style={{
                        flex: 1,
                        maxWidth: 16,
                        // A small amount next to a large one must stay visible.
                        height:
                          bucket[s] > 0 ? Math.max(3, (bucket[s] / top) * (PLOT_HEIGHT - 12)) : 0,
                        borderTopLeftRadius: 4,
                        borderTopRightRadius: 4,
                        backgroundColor: colors[s],
                      }}
                    />
                  ))}
                </View>
                {labels.has(index) ? (
                  <View style={{ height: 24, alignItems: "center", justifyContent: "flex-end" }}>
                    <ThemedText
                      variant="xs"
                      color={active ? "foreground" : "mutedForeground"}
                      numberOfLines={1}
                      style={{ width: 64, textAlign: "center" }}
                    >
                      {shortLabel(bucket)}
                    </ThemedText>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
