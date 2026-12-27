import { useTranslation } from "react-i18next";
import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTheme } from "@/contexts/theme-context";
import ThemedText from "@/components/ui/text";

interface NumericKeypadProps {
  expression: string;
  onChangeExpression: (next: string) => void;
  showOperators?: boolean;
}

const OPS = new Set(["+", "-", "×", "÷"]);

/** Evaluates a simple arithmetic expression (e.g. "1500+250") safely. */
export function evaluateKeypadExpression(expr: string): number | null {
  const clean = expr
    .replace(/,/g, ".")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[^0-9.+\-*/]/g, "");
  if (!clean || clean === ".") return null;
  // Strip trailing operator
  const trimmed = clean.replace(/[+\-*/]+$/, "");
  if (!trimmed) return null;
  try {
    // Tokenize numbers and + - * / without eval
    const tokens = trimmed.match(/(\d+\.?\d*|\.\d+|[+\-*/])/g);
    if (!tokens || tokens.length === 0) return null;
    // Pass 1: * and /
    const pass1: Array<number | string> = [];
    let i = 0;
    while (i < tokens.length) {
      const tok = tokens[i];
      if ((tok === "*" || tok === "/") && pass1.length > 0 && i + 1 < tokens.length) {
        const prev = Number(pass1.pop());
        const next = Number(tokens[i + 1]);
        if (!Number.isFinite(prev) || !Number.isFinite(next)) return null;
        if (tok === "/" && next === 0) return null;
        pass1.push(tok === "*" ? prev * next : prev / next);
        i += 2;
      } else {
        pass1.push(
          OPS.has(tok) || tok === "*" || tok === "/" || tok === "+" || tok === "-"
            ? tok
            : Number(tok)
        );
        i += 1;
      }
    }
    // Pass 2: + and -
    let acc = Number(pass1[0]);
    if (!Number.isFinite(acc)) return null;
    for (let j = 1; j < pass1.length; j += 2) {
      const op = pass1[j];
      const val = Number(pass1[j + 1]);
      if (!Number.isFinite(val)) break;
      if (op === "+") acc += val;
      else if (op === "-") acc -= val;
    }
    return Number.isFinite(acc) && acc >= 0 ? Math.round(acc * 1000) / 1000 : null;
  } catch {
    return null;
  }
}

export function NumericKeypad({
  expression,
  onChangeExpression,
  showOperators = true,
}: NumericKeypadProps) {
  const { t } = useTranslation();
  const { theme, isDark } = useTheme();

  const press = (key: string) => {
    Haptics.selectionAsync().catch(() => {});
    if (key === "BACK") {
      onChangeExpression(expression.slice(0, -1));
      return;
    }
    if (key === ".") {
      const parts = expression.split(/[+\-×÷]/);
      const currentNum = parts[parts.length - 1] ?? "";
      if (currentNum.includes(".")) return;
      onChangeExpression(currentNum === "" ? expression + "0." : expression + ".");
      return;
    }
    if (OPS.has(key)) {
      if (!expression) return;
      const last = expression.slice(-1);
      if (OPS.has(last)) {
        onChangeExpression(expression.slice(0, -1) + key);
      } else {
        onChangeExpression(expression + key);
      }
      return;
    }
    if (expression === "0" && key !== ".") {
      onChangeExpression(key);
      return;
    }
    onChangeExpression(expression + key);
  };

  const rows = showOperators
    ? [
        ["7", "8", "9", "÷"],
        ["4", "5", "6", "×"],
        ["1", "2", "3", "-"],
        [".", "0", "BACK", "+"],
      ]
    : [
        ["7", "8", "9"],
        ["4", "5", "6"],
        ["1", "2", "3"],
        [".", "0", "BACK"],
      ];

  const opBg = isDark ? theme.colors.primary + "24" : "#ECFDF5";
  const opFg = theme.colors.primary;

  return (
    <View style={{ gap: 8, direction: "ltr" }}>
      {rows.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((key) => {
            const isOp = OPS.has(key);
            const isBack = key === "BACK";
            return (
              <TouchableOpacity
                key={key}
                accessibilityRole="button"
                accessibilityLabel={isBack ? t("common.backspace") : key}
                activeOpacity={0.7}
                onPress={() => press(key)}
                onLongPress={
                  isBack
                    ? () => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        onChangeExpression("");
                      }
                    : undefined
                }
                style={{
                  flex: 1,
                  height: 52,
                  borderRadius: theme.borderRadius.lg,
                  backgroundColor: isOp ? opBg : theme.colors.card,
                  borderWidth: theme.borders.thin,
                  borderColor: isOp ? opFg + "33" : theme.colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isBack ? (
                  <Ionicons name="backspace-outline" size={22} color={theme.colors.foreground} />
                ) : (
                  <ThemedText
                    variant="xl"
                    weight="semibold"
                    style={{ color: isOp ? opFg : theme.colors.foreground }}
                  >
                    {key}
                  </ThemedText>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}
