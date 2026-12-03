import { useCallback, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  FlatList,
  StyleSheet,
} from "react-native";
import { Link, useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

const BIRTH_KEY = "birthDate";
const TODOS_KEY = "todos";
const CELL = 12;
const GAP = 3;
const STEP = CELL + GAP;
const LABEL_H = 16;
const DAY_MS = 86400000;

const COLORS = {
  future: "#ebedf0", // 아직 오지 않은 날 (이번 주)
  lived: "#9be9a8", // 살아온 날
  level1: "#40c463", // 그날 완료한 할 일 1개
  level2: "#30a14e", // 2~3개
  level3: "#216e39", // 4개 이상
};

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

// 달 더하기 (31일 -> 28일 등은 그 달의 마지막 날로 맞춤)
const addMonths = (d: Date, n: number) => {
  const y = d.getFullYear();
  const m = d.getMonth() + n;
  const lastDay = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d.getDate(), lastDay));
};

// 생일부터 오늘까지 "몇 년 몇 개월 며칠"
const diffYMD = (birth: Date, today: Date) => {
  let totalMonths =
    (today.getFullYear() - birth.getFullYear()) * 12 +
    (today.getMonth() - birth.getMonth());
  if (addMonths(birth, totalMonths) > today) totalMonths -= 1;
  const anchor = addMonths(birth, totalMonths);
  const days = Math.round((today.getTime() - anchor.getTime()) / DAY_MS);
  return {
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
    days,
  };
};

// 입력값 검사 (없는 날짜, 미래 날짜는 막음)
const parseBirth = (y: string, m: string, d: string): Date | null => {
  const yy = Number(y);
  const mm = Number(m);
  const dd = Number(d);
  if (!Number.isInteger(yy) || !Number.isInteger(mm) || !Number.isInteger(dd)) {
    return null;
  }
  if (yy < 1900 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const date = new Date(yy, mm - 1, dd);
  if (
    date.getFullYear() !== yy ||
    date.getMonth() !== mm - 1 ||
    date.getDate() !== dd
  ) {
    return null;
  }
  if (date > new Date()) return null;
  return date;
};

export default function LifeScreen() {
  const [birth, setBirth] = useState<Date | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [yearText, setYearText] = useState("");
  const [monthText, setMonthText] = useState("");
  const [dayText, setDayText] = useState("");
  const [error, setError] = useState("");
  const [doneByDate, setDoneByDate] = useState<Record<string, number>>({});
  const listRef = useRef<FlatList<number>>(null);

  // 화면이 열릴 때마다 생일과 완료한 할 일 불러오기
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        try {
          const savedBirth = await AsyncStorage.getItem(BIRTH_KEY);
          if (active && savedBirth) {
            const [y, m, d] = savedBirth.split("-").map(Number);
            setBirth(new Date(y, m - 1, d));
          }
          const savedTodos = await AsyncStorage.getItem(TODOS_KEY);
          if (active && savedTodos) {
            const list = JSON.parse(savedTodos) as {
              date?: string;
              done: boolean;
            }[];
            const map: Record<string, number> = {};
            list.forEach((t) => {
              if (t.done && t.date) map[t.date] = (map[t.date] ?? 0) + 1;
            });
            setDoneByDate(map);
          }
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

  const saveBirth = async () => {
    const date = parseBirth(yearText, monthText, dayText);
    if (!date) {
      setError("올바른 생년월일을 입력해주세요. (예: 1995 / 3 / 21)");
      return;
    }
    setError("");
    try {
      await AsyncStorage.setItem(BIRTH_KEY, keyOf(date));
    } catch (e) {
      console.log("저장 실패", e);
    }
    setBirth(date);
    setEditing(false);
  };

  const startEditing = () => {
    if (birth) {
      setYearText(String(birth.getFullYear()));
      setMonthText(String(birth.getMonth() + 1));
      setDayText(String(birth.getDate()));
    }
    setError("");
    setEditing(true);
  };

  const showForm = !birth || editing;
  const today = startOfDay(new Date());

  // ---------- 잔디 계산 ----------
  let summary = null as null | {
    years: number;
    months: number;
    days: number;
    totalDays: number;
  };
  let weeks: number[] = [];
  let startSunday = today;

  if (birth) {
    summary = {
      ...diffYMD(birth, today),
      totalDays: Math.round((today.getTime() - birth.getTime()) / DAY_MS),
    };
    startSunday = new Date(
      birth.getFullYear(),
      birth.getMonth(),
      birth.getDate() - birth.getDay()
    );
    const daysSince = Math.round(
      (today.getTime() - startSunday.getTime()) / DAY_MS
    );
    weeks = Array.from({ length: Math.floor(daysSince / 7) + 1 }, (_, i) => i);
  }

  const dayAt = (week: number, dayIndex: number) =>
    new Date(
      startSunday.getFullYear(),
      startSunday.getMonth(),
      startSunday.getDate() + week * 7 + dayIndex
    );

  const colorFor = (day: Date) => {
    if (!birth || day < birth) return "transparent";
    if (day > today) return COLORS.future;
    const done = doneByDate[keyOf(day)] ?? 0;
    if (done >= 4) return COLORS.level3;
    if (done >= 2) return COLORS.level2;
    if (done >= 1) return COLORS.level1;
    return COLORS.lived;
  };

  const renderWeek = ({ item: week }: { item: number }) => {
    // 이 주에 1일이 있으면 월(1월이면 연도) 라벨 표시
    let label = "";
    for (let d = 0; d < 7; d++) {
      const day = dayAt(week, d);
      if (day.getDate() === 1) {
        label =
          day.getMonth() === 0 ? `${day.getFullYear()}` : `${day.getMonth() + 1}월`;
        break;
      }
    }
    return (
      <View style={{ width: STEP }}>
        <View style={styles.labelBox}>
          {label !== "" && (
            <Text style={styles.monthLabel} numberOfLines={1}>
              {label}
            </Text>
          )}
        </View>
        {[0, 1, 2, 3, 4, 5, 6].map((d) => (
          <View
            key={d}
            style={[styles.cell, { backgroundColor: colorFor(dayAt(week, d)) }]}
          />
        ))}
      </View>
    );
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
        <Text style={styles.pageTitle}>내 인생 잔디</Text>

        {!loaded ? (
          <Text style={styles.empty}>불러오는 중...</Text>
        ) : showForm ? (
          <View>
            <Text style={styles.formTitle}>태어난 날을 입력해주세요</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={[styles.input, { width: 90 }]}
                value={yearText}
                onChangeText={setYearText}
                placeholder="1995"
                placeholderTextColor="#999"
                keyboardType="number-pad"
                maxLength={4}
              />
              <Text style={styles.unit}>년</Text>
              <TextInput
                style={[styles.input, { width: 60 }]}
                value={monthText}
                onChangeText={setMonthText}
                placeholder="3"
                placeholderTextColor="#999"
                keyboardType="number-pad"
                maxLength={2}
              />
              <Text style={styles.unit}>월</Text>
              <TextInput
                style={[styles.input, { width: 60 }]}
                value={dayText}
                onChangeText={setDayText}
                placeholder="21"
                placeholderTextColor="#999"
                keyboardType="number-pad"
                maxLength={2}
              />
              <Text style={styles.unit}>일</Text>
            </View>
            {error !== "" && <Text style={styles.error}>{error}</Text>}
            <Text style={styles.note}>생년월일은 이 폰 안에만 저장돼요.</Text>
            <View style={styles.buttonRow}>
              <Pressable style={styles.saveButton} onPress={saveBirth}>
                <Text style={styles.saveButtonText}>확인</Text>
              </Pressable>
              {birth && (
                <Pressable
                  style={styles.cancelButton}
                  onPress={() => setEditing(false)}
                >
                  <Text style={styles.cancelButtonText}>취소</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : (
          summary && (
            <View>
              {/* 요약 */}
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>태어난 지</Text>
                <Text style={styles.summaryMain}>
                  {summary.years}년 {summary.months}개월 {summary.days}일
                </Text>
                <Text style={styles.summarySub}>
                  총 {summary.totalDays.toLocaleString()}일 ·{" "}
                  {Math.floor(summary.totalDays / 7).toLocaleString()}주
                </Text>
                <Pressable onPress={startEditing}>
                  <Text style={styles.editText}>
                    생일 {keyOf(birth!)} · 바꾸기
                  </Text>
                </Pressable>
              </View>

              {/* 잔디 */}
              <Text style={styles.gridTitle}>살아온 날들</Text>
              <View style={styles.gridRow}>
                <View style={styles.weekdayCol}>
                  <View style={{ height: LABEL_H }} />
                  {["", "월", "", "수", "", "금", ""].map((w, i) => (
                    <View key={i} style={styles.weekdayCell}>
                      <Text style={styles.weekdayText}>{w}</Text>
                    </View>
                  ))}
                </View>
                <FlatList
                  ref={listRef}
                  style={styles.list}
                  horizontal
                  data={weeks}
                  extraData={doneByDate}
                  keyExtractor={(w) => String(w)}
                  renderItem={renderWeek}
                  getItemLayout={(_, index) => ({
                    length: STEP,
                    offset: STEP * index,
                    index,
                  })}
                  initialNumToRender={30}
                  windowSize={11}
                  showsHorizontalScrollIndicator={false}
                  onContentSizeChange={() =>
                    listRef.current?.scrollToEnd({ animated: false })
                  }
                />
              </View>

              {/* 범례 */}
              <View style={styles.legend}>
                <Text style={styles.legendText}>살아온 날</Text>
                <View style={[styles.legendBox, { backgroundColor: COLORS.lived }]} />
                <Text style={styles.legendText}>완료한 할 일 적음</Text>
                <View style={[styles.legendBox, { backgroundColor: COLORS.level1 }]} />
                <View style={[styles.legendBox, { backgroundColor: COLORS.level2 }]} />
                <View style={[styles.legendBox, { backgroundColor: COLORS.level3 }]} />
                <Text style={styles.legendText}>많음</Text>
              </View>
              <Text style={styles.note}>
                하루가 한 칸이에요. 그날 완료한 할 일이 많을수록 진한 초록색이에요.
                오른쪽 끝이 오늘이고, 좌우로 밀어서 지난날을 볼 수 있어요.
              </Text>
            </View>
          )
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
  empty: { textAlign: "center", color: "#888", marginTop: 40 },

  formTitle: { fontSize: 18, fontWeight: "600", color: "#000", marginBottom: 14 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: "#000",
    textAlign: "center",
  },
  unit: { fontSize: 16, color: "#444", marginRight: 6 },
  error: { color: "#dc2626", marginTop: 10, fontSize: 13 },
  note: { color: "#888", fontSize: 12, marginTop: 10, lineHeight: 18 },
  buttonRow: { flexDirection: "row", gap: 10, marginTop: 18 },
  saveButton: {
    backgroundColor: "#2563eb",
    borderRadius: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  saveButtonText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  cancelButton: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  cancelButtonText: { color: "#444", fontSize: 16 },

  summaryCard: {
    backgroundColor: "#f0fdf4",
    borderRadius: 14,
    padding: 18,
    marginBottom: 24,
  },
  summaryLabel: { fontSize: 13, color: "#166534" },
  summaryMain: { fontSize: 28, fontWeight: "bold", color: "#14532d", marginTop: 4 },
  summarySub: { fontSize: 14, color: "#166534", marginTop: 6 },
  editText: { fontSize: 12, color: "#2563eb", marginTop: 12 },

  gridTitle: { fontSize: 16, fontWeight: "600", color: "#000", marginBottom: 10 },
  gridRow: { flexDirection: "row" },
  weekdayCol: { width: 20 },
  weekdayCell: { height: STEP, justifyContent: "center" },
  weekdayText: { fontSize: 9, color: "#666" },
  list: { flexGrow: 0, height: LABEL_H + 7 * STEP },
  labelBox: { height: LABEL_H },
  monthLabel: {
    position: "absolute",
    left: 0,
    width: 44,
    fontSize: 10,
    color: "#666",
  },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: 2,
    marginBottom: GAP,
    marginRight: GAP,
  },

  legend: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 14,
  },
  legendText: { fontSize: 11, color: "#666" },
  legendBox: { width: 12, height: 12, borderRadius: 2 },
});