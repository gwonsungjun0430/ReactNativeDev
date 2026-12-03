import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { confirmDelete } from "../lib/confirmDelete";
import {
  TimeFormat,
  formatSlotClock,
  useTimeFormat,
} from "../lib/timeSettings";

type Todo = {
  id: string;
  title: string;
  done: boolean;
  date?: string;
  slots?: number[]; // 10분 단위 칸 번호 (0~143, 시계 기준 시각)
};

const STORAGE_KEY = "todos";
const MORNING_KEY = "morningPromptDismissed";
const MORNING_START = 5; // 아침 시작 시각 (5시)
const MORNING_END = 12; // 아침 끝 시각 (12시 전까지)

const MENU_ITEMS: { label: string; href: string }[] = [
  { label: "🕒 일정", href: "/schedule" },
  { label: "📅 달력", href: "/calendar" },
  { label: "🧭 정리", href: "/focus" },
  { label: "🌱 인생 잔디", href: "/life" },
  { label: "⚙️ 설정", href: "/settings" },
];

const QUOTES = [
  "한번 지나간 시간은 다시 돌아오지 않는다.",
  "오늘 하루는 만족스러우셨나요?",
  "오늘 하루에 집중하고 조급하지 마라.",
  "너의 속도대로 차근차근 가라.",
  "타인과 비교하지 말고 모든 것에 감사하라.",
];

const COLORS = ["#6d28d9", "#2563eb", "#059669", "#d97706", "#db2777", "#0891b2"];
const SLOTS_PER_DAY = 144;
const DAY_START_SLOT = 5 * 6; // 시간표는 5시부터 시작

const pad = (n: number) => String(n).padStart(2, "0");

const getTodayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const colorOf = (id: string) =>
  COLORS[(parseInt(id.slice(-3), 10) || 0) % COLORS.length];

// 2시간 30분 형식
const formatKorean = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}시간 ${m}분`;
  if (h) return `${h}시간`;
  return `${m}분`;
};

// 5시를 기준으로 한 하루의 순서 (이어진 칸을 찾기 위해 사용)
const dayOrder = (slot: number) =>
  (slot - DAY_START_SLOT + SLOTS_PER_DAY) % SLOTS_PER_DAY;

// 이어진 칸들을 "09:00 ~ 11:00" 구간으로 묶기
const getRangeTexts = (slots: number[], format: TimeFormat) => {
  if (slots.length === 0) return [];
  const sorted = [...slots].sort((a, b) => dayOrder(a) - dayOrder(b));
  const ranges: { start: number; end: number }[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (dayOrder(cur) === dayOrder(prev) + 1) {
      prev = cur;
      continue;
    }
    ranges.push({ start, end: prev + 1 });
    start = cur;
    prev = cur;
  }
  ranges.push({ start, end: prev + 1 });
  return ranges.map(
    (r) =>
      `${formatSlotClock(r.start, format)} ~ ${formatSlotClock(r.end, format)}`
  );
};

export default function Index() {
  const [text, setText] = useState("");
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loaded, setLoaded] = useState(false);

  const router = useRouter();
  const todayKey = getTodayKey();
  const timeFormat = useTimeFormat();

  // ---------- 햄버거 메뉴 ----------
  const [menuOpen, setMenuOpen] = useState(false);

  // ---------- 아침 기록 안내 ----------
  const [morningOpen, setMorningOpen] = useState(false);
  const [morningText, setMorningText] = useState("");
  const morningChecked = useRef(false);

  useEffect(() => {
    if (!loaded || morningChecked.current) return;
    morningChecked.current = true;
    const hour = new Date().getHours();
    if (hour < MORNING_START || hour >= MORNING_END) return;
    if (todos.some((t) => t.date === todayKey)) return;
    AsyncStorage.getItem(MORNING_KEY)
      .then((saved) => {
        if (saved !== todayKey) setMorningOpen(true);
      })
      .catch(() => setMorningOpen(true));
  }, [loaded, todos, todayKey]);

  const addMorningTodo = () => {
    const title = morningText.trim();
    if (!title) return;
    setTodos((prev) => [
      { id: Date.now().toString(), title, done: false, date: todayKey },
      ...prev,
    ]);
    setMorningText("");
  };

  const dismissMorningToday = () => {
    AsyncStorage.setItem(MORNING_KEY, todayKey).catch(() => {});
    setMorningOpen(false);
  };

  // ---------- 뒤로 가기 배너 ----------
  const [quote, setQuote] = useState<string | null>(null);
  const quoteRef = useRef<string | null>(null);
  const lastQuoteIndex = useRef(-1);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fade = useRef(new Animated.Value(0)).current;

  const showQuote = useCallback(() => {
    let index = Math.floor(Math.random() * QUOTES.length);
    if (index === lastQuoteIndex.current) index = (index + 1) % QUOTES.length;
    lastQuoteIndex.current = index;
    quoteRef.current = QUOTES[index];
    setQuote(QUOTES[index]);
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: 250,
      useNativeDriver: true,
    }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      quoteRef.current = null;
      setQuote(null);
    }, 4000);
  }, [fade]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          // 열려 있는 창이 있으면 그 창만 닫기
          if (menuOpen) {
            setMenuOpen(false);
            return true;
          }
          if (morningOpen) {
            setMorningOpen(false);
            return true;
          }
          // 이전 화면이 있으면 기본 뒤로 가기
          if (router.canGoBack()) return false;
          // 배너가 떠 있을 때 한 번 더 누르면 앱 종료
          if (quoteRef.current) {
            BackHandler.exitApp();
            return true;
          }
          showQuote();
          return true;
        }
      );
      return () => subscription.remove();
    }, [router, showQuote, menuOpen, morningOpen])
  );

  useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  // ---------- 할 일 불러오기/저장 ----------
  // 이 화면이 열릴 때마다 저장된 목록 불러오기
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        try {
          const saved = await AsyncStorage.getItem(STORAGE_KEY);
          if (active && saved) setTodos(JSON.parse(saved));
        } catch (e) {
          console.log("불러오기 실패", e);
        } finally {
          if (active) setLoaded(true);
        }
      };
      load();
      return () => {
        active = false;
      };
    }, [])
  );

  // 목록이 바뀔 때마다 자동 저장
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(todos)).catch((e) =>
      console.log("저장 실패", e)
    );
  }, [todos, loaded]);

  const addTodo = () => {
    const title = text.trim();
    if (!title) return;
    setTodos((prev) => [
      { id: Date.now().toString(), title, done: false, date: todayKey },
      ...prev,
    ]);
    setText("");
  };

  const toggleTodo = (id: string) => {
    setTodos((prev) =>
      prev.map((todo) =>
        todo.id === id ? { ...todo, done: !todo.done } : todo
      )
    );
  };

  const deleteTodo = (id: string) => {
    setTodos((prev) => prev.filter((todo) => todo.id !== id));
  };

  // 오늘 할 일 + 날짜 없는 예전 할 일만 표시
  const todayTodos = todos.filter((t) => !t.date || t.date === todayKey);
  const doneCount = todayTodos.filter((t) => t.done).length;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.titleRow}>
        <Text style={styles.title}>오늘 할 일</Text>
        <Pressable
          style={styles.menuButton}
          onPress={() => setMenuOpen(true)}
          hitSlop={8}
        >
          <Text style={styles.menuIcon}>☰</Text>
        </Pressable>
      </View>
      <Text style={styles.count}>
        완료 {doneCount} / 전체 {todayTodos.length}
      </Text>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="할 일을 입력하세요"
          placeholderTextColor="#888"
          onSubmitEditing={addTodo}
          returnKeyType="done"
        />
        <Pressable style={styles.addButton} onPress={addTodo}>
          <Text style={styles.addButtonText}>추가</Text>
        </Pressable>
      </View>

      <FlatList
        data={todayTodos}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        extraData={timeFormat}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {loaded ? "오늘 할 일이 없어요. 하나 추가해보세요!" : "불러오는 중..."}
          </Text>
        }
        renderItem={({ item }) => {
          const minutes = (item.slots?.length ?? 0) * 10;
          const ranges = getRangeTexts(item.slots ?? [], timeFormat);
          return (
            <View style={styles.item}>
              <Pressable
                style={styles.itemMain}
                onPress={() => toggleTodo(item.id)}
              >
                <View
                  style={[styles.checkbox, item.done && styles.checkboxDone]}
                >
                  {item.done && <Text style={styles.checkMark}>✓</Text>}
                </View>
                <View style={styles.itemTextBox}>
                  <Text
                    style={[styles.itemText, item.done && styles.itemTextDone]}
                  >
                    {item.title}
                  </Text>
                  {minutes > 0 ? (
                    <>
                      <Text
                        style={[styles.timeText, { color: colorOf(item.id) }]}
                      >
                        {formatKorean(minutes)}
                      </Text>
                      {ranges.map((r) => (
                        <Text key={r} style={styles.rangeText}>
                          {r}
                        </Text>
                      ))}
                    </>
                  ) : (
                    <Text style={styles.noTimeText}>시간 미설정</Text>
                  )}
                </View>
              </Pressable>
              <Pressable
                onPress={() =>
                  confirmDelete(item.title, () => deleteTodo(item.id))
                }
              >
                <Text style={styles.deleteText}>삭제</Text>
              </Pressable>
            </View>
          );
        }}
      />

      {/* 뒤로 가기 배너 */}
      {quote && (
        <Animated.View style={[styles.banner, { opacity: fade }]}>
          <Text style={styles.bannerText}>{quote}</Text>
          <Text style={styles.bannerHint}>한 번 더 뒤로 가면 앱이 종료돼요</Text>
        </Animated.View>
      )}

      {/* 아침 기록 안내 창 */}
      <Modal
        visible={morningOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMorningOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>좋은 아침이에요 ☀️</Text>
            <Text style={styles.modalSub}>오늘 할 일을 기록해볼까요?</Text>

            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={morningText}
                onChangeText={setMorningText}
                placeholder="오늘 할 일"
                placeholderTextColor="#888"
                onSubmitEditing={addMorningTodo}
                returnKeyType="done"
                autoFocus
              />
              <Pressable style={styles.addButton} onPress={addMorningTodo}>
                <Text style={styles.addButtonText}>추가</Text>
              </Pressable>
            </View>

            {todos
              .filter((t) => t.date === todayKey)
              .slice(0, 5)
              .map((t) => (
                <Text key={t.id} style={styles.modalItem}>
                  • {t.title}
                </Text>
              ))}

            <Pressable
              style={styles.modalDone}
              onPress={() => setMorningOpen(false)}
            >
              <Text style={styles.modalDoneText}>완료</Text>
            </Pressable>
            <Pressable onPress={dismissMorningToday}>
              <Text style={styles.modalSkip}>오늘은 그만 보기</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 햄버거 메뉴 창 */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={styles.menuOverlay}
          onPress={() => setMenuOpen(false)}
        >
          <View style={styles.menuCard}>
            {MENU_ITEMS.map((item) => (
              <Pressable
                key={item.href}
                style={styles.menuItem}
                onPress={() => {
                  setMenuOpen(false);
                  router.push(item.href as any);
                }}
              >
                <Text style={styles.menuItemText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 70,
    paddingHorizontal: 20,
    backgroundColor: "#fff",
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 28, fontWeight: "bold", color: "#000" },
  count: { color: "#666", marginTop: 4, marginBottom: 20 },
  inputRow: { flexDirection: "row", gap: 8, marginBottom: 20 },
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
    backgroundColor: "#2563eb",
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  addButtonText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  listContent: { paddingBottom: 60 },
  item: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  itemMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    marginRight: 12,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  checkboxDone: { backgroundColor: "#2563eb" },
  checkMark: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  itemTextBox: { flex: 1 },
  itemText: { fontSize: 16, color: "#000" },
  itemTextDone: { textDecorationLine: "line-through", color: "#999" },
  timeText: { fontSize: 13, fontWeight: "600", marginTop: 3 },
  rangeText: { fontSize: 12, color: "#666", marginTop: 1 },
  noTimeText: { fontSize: 12, color: "#aaa", marginTop: 3 },
  deleteText: { color: "#dc2626", fontWeight: "600" },
  empty: { textAlign: "center", color: "#888", marginTop: 40 },

  // 햄버거 메뉴
  menuButton: { padding: 6 },
  menuIcon: { fontSize: 26, color: "#2563eb" },
  menuOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
    alignItems: "flex-end",
    paddingTop: 100,
    paddingRight: 20,
  },
  menuCard: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingVertical: 6,
    minWidth: 160,
    elevation: 8,
  },
  menuItem: { paddingVertical: 14, paddingHorizontal: 20 },
  menuItemText: { fontSize: 16, color: "#111", fontWeight: "600" },

  // 아침 안내 창
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  modalCard: { backgroundColor: "#fff", borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 22, fontWeight: "bold", color: "#000" },
  modalSub: { fontSize: 15, color: "#666", marginTop: 6, marginBottom: 16 },
  modalItem: { fontSize: 15, color: "#333", marginTop: 6 },
  modalDone: {
    backgroundColor: "#2563eb",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 18,
  },
  modalDoneText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  modalSkip: { textAlign: "center", color: "#888", fontSize: 13, marginTop: 14 },

  // 뒤로 가기 배너
  banner: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 40,
    backgroundColor: "#111827",
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 18,
    elevation: 10,
    zIndex: 10,
    pointerEvents: "none",
  },
  bannerText: { color: "#fff", fontSize: 16, fontWeight: "600", lineHeight: 22 },
  bannerHint: { color: "#9ca3af", fontSize: 12, marginTop: 6 },
});