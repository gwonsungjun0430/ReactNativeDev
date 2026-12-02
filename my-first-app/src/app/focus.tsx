 import { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import { Link } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { confirmDelete } from "../lib/confirmDelete";

type TabKey = "can" | "cannot" | "nowCan" | "nowCannot";
type Item = { id: string; text: string };
type Lists = Record<TabKey, Item[]>;

const STORAGE_KEY = "focusLists";

const EMPTY: Lists = { can: [], cannot: [], nowCan: [], nowCannot: [] };

const TABS: {
  key: TabKey;
  short: string;
  title: string;
  hint: string;
  moveTo: TabKey;
  moveLabel: string;
  color: string;
}[] = [
  {
    key: "can",
    short: "통제 가능",
    title: "통제할 수 있는 것",
    hint: "내 선택과 노력으로 바꿀 수 있는 것",
    moveTo: "cannot",
    moveLabel: "통제 불가로",
    color: "#2563eb",
  },
  {
    key: "cannot",
    short: "통제 불가",
    title: "통제할 수 없는 것",
    hint: "내가 바꿀 수 없는 것",
    moveTo: "can",
    moveLabel: "통제 가능으로",
    color: "#6b7280",
  },
  {
    key: "nowCan",
    short: "지금 가능",
    title: "지금 할 수 있는 것",
    hint: "지금 바로 시작할 수 있는 것",
    moveTo: "nowCannot",
    moveLabel: "지금 불가로",
    color: "#059669",
  },
  {
    key: "nowCannot",
    short: "지금 불가",
    title: "지금 할 수 없는 것",
    hint: "지금은 할 수 없는 것",
    moveTo: "nowCan",
    moveLabel: "지금 가능으로",
    color: "#d97706",
  },
];

export default function FocusScreen() {
  const [lists, setLists] = useState<Lists>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<TabKey>("can");
  const [text, setText] = useState("");

  // 처음 열 때 저장된 내용 불러오기
  useEffect(() => {
    const load = async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved) setLists({ ...EMPTY, ...JSON.parse(saved) });
      } catch (e) {
        console.log("불러오기 실패", e);
      } finally {
        setLoaded(true);
      }
    };
    load();
  }, []);

  // 바뀔 때마다 자동 저장
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(lists)).catch((e) =>
      console.log("저장 실패", e)
    );
  }, [lists, loaded]);

  const current = TABS.find((t) => t.key === tab)!;
  const items = lists[tab];

  const addItem = () => {
    const value = text.trim();
    if (!value) return;
    setLists((prev) => ({
      ...prev,
      [tab]: [{ id: Date.now().toString(), text: value }, ...prev[tab]],
    }));
    setText("");
  };

  // 반대쪽 탭으로 옮기기
  const moveItem = (id: string) => {
    const target = current.moveTo;
    setLists((prev) => {
      const item = prev[tab].find((i) => i.id === id);
      if (!item) return prev;
      return {
        ...prev,
        [tab]: prev[tab].filter((i) => i.id !== id),
        [target]: [item, ...prev[target]],
      };
    });
  };

  const deleteItem = (id: string) => {
    setLists((prev) => ({
      ...prev,
      [tab]: prev[tab].filter((i) => i.id !== id),
    }));
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.container}>
        <Link href="/" style={styles.backLink}>
          ← 오늘 할 일
        </Link>
        <Text style={styles.pageTitle}>통제 · 지금 정리</Text>

        {/* 탭 */}
        <View style={styles.tabRow}>
          {TABS.map((t, i) => {
            const selected = t.key === tab;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                style={[
                  styles.tab,
                  i === 2 && styles.tabGroupGap,
                  selected && { borderBottomColor: t.color },
                ]}
              >
                <Text
                  style={[
                    styles.tabText,
                    selected && { color: t.color, fontWeight: "700" },
                  ]}
                >
                  {t.short}
                </Text>
                <Text style={[styles.tabCount, selected && { color: t.color }]}>
                  {lists[t.key].length}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.heading, { color: current.color }]}>
          {current.title}
        </Text>
        <Text style={styles.hint}>{current.hint}</Text>

        {/* 입력 */}
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={`${current.title}을 적어보세요`}
            placeholderTextColor="#888"
            onSubmitEditing={addItem}
            returnKeyType="done"
          />
          <Pressable
            style={[styles.addButton, { backgroundColor: current.color }]}
            onPress={addItem}
          >
            <Text style={styles.addButtonText}>추가</Text>
          </Pressable>
        </View>

        {/* 목록 */}
        {items.length === 0 ? (
          <Text style={styles.empty}>
            {loaded ? "아직 적은 내용이 없어요." : "불러오는 중..."}
          </Text>
        ) : (
          items.map((item) => (
            <View key={item.id} style={styles.item}>
              <Text style={styles.itemText}>{item.text}</Text>
              <View style={styles.itemActions}>
                <Pressable onPress={() => moveItem(item.id)}>
                  <Text style={[styles.moveText, { color: current.color }]}>
                    {current.moveLabel}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    confirmDelete(item.text, () => deleteItem(item.id))
                  }
                >
                  <Text style={styles.deleteText}>삭제</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: "#fff" },
  content: { paddingTop: 60, paddingBottom: 60, paddingHorizontal: 20 },
  container: { width: "100%", maxWidth: 560, alignSelf: "center" },
  backLink: { color: "#2563eb", fontSize: 16, marginBottom: 16 },
  pageTitle: { fontSize: 26, fontWeight: "bold", color: "#000", marginBottom: 20 },

  tabRow: { flexDirection: "row" },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 3,
    borderBottomColor: "#e5e7eb",
  },
  tabGroupGap: { marginLeft: 12 },
  tabText: { fontSize: 14, color: "#666" },
  tabCount: { fontSize: 12, color: "#999", marginTop: 2 },

  heading: { fontSize: 20, fontWeight: "bold", marginTop: 20 },
  hint: { fontSize: 13, color: "#666", marginTop: 4, marginBottom: 14 },

  inputRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: "#000",
  },
  addButton: {
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  addButtonText: { color: "#fff", fontWeight: "bold", fontSize: 16 },

  empty: { textAlign: "center", color: "#888", marginTop: 32 },
  item: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  itemText: { fontSize: 16, color: "#000" },
  itemActions: { flexDirection: "row", gap: 16, marginTop: 8 },
  moveText: { fontSize: 13, fontWeight: "600" },
  deleteText: { fontSize: 13, color: "#dc2626", fontWeight: "600" },
});