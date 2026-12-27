import React, { useMemo, useState } from "react";
import { FlatList, Modal, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/theme-context";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { SearchField } from "@/components/ui/search-field";
import SafeAreaView from "@/components/ui/safe-area-view";
import ThemedText from "@/components/ui/text";
import type { Category } from "@/types";

interface CategoryPickerModalProps {
  visible: boolean;
  onClose: () => void;
  categories: Category[];
  selectedId?: string | null;
  onSelect: (category: Category) => void;
  title?: string;
}

export function CategoryPickerModal({
  visible,
  onClose,
  categories,
  selectedId,
  onSelect,
  title,
}: CategoryPickerModalProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => {
      const label = resolveCategoryLabel(c, (k) => t(k) as string).toLowerCase();
      return label.includes(q) || c.name.toLowerCase().includes(q);
    });
  }, [categories, search, t]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
            borderBottomWidth: theme.borders.hairline,
            borderBottomColor: theme.colors.border,
          }}
        >
          <TouchableOpacity
            accessibilityLabel={t("common.close")}
            accessibilityRole="button"
            onPress={onClose}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="close" size={24} color={theme.colors.foreground} />
          </TouchableOpacity>
          <ThemedText variant="lg" weight="bold">
            {title || t("finance.category")}
          </ThemedText>
          <View style={{ width: 44 }} />
        </View>

        <View style={{ padding: theme.spacing.md }}>
          <SearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("common.search", "Rechercher...")}
          />
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: theme.spacing.md, paddingBottom: 32, gap: 8 }}
          renderItem={({ item }) => {
            const label = resolveCategoryLabel(item, (k) => t(k) as string);
            const selected = item.id === selectedId;
            return (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: selected }}
                activeOpacity={0.75}
                onPress={() => {
                  onSelect(item);
                  onClose();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  padding: theme.spacing.md,
                  borderRadius: theme.borderRadius.lg,
                  backgroundColor: selected ? theme.colors.primary + "12" : theme.colors.card,
                  borderWidth: selected ? 1.5 : 1,
                  borderColor: selected ? theme.colors.primary : theme.colors.border,
                  gap: theme.spacing.md,
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: (item.color || theme.colors.primary) + "22",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons
                    name={(item.icon as any) || "pricetag-outline"}
                    size={20}
                    color={item.color || theme.colors.primary}
                  />
                </View>
                <ThemedText weight={selected ? "bold" : "medium"} style={{ flex: 1 }}>
                  {label}
                </ThemedText>
                {selected ? (
                  <Ionicons name="checkmark-circle" size={22} color={theme.colors.primary} />
                ) : null}
              </TouchableOpacity>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}
